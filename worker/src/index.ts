// 우쿨렐레 레슨 앱 API (SPEC 7장) — Cloudflare Worker
import { hashPin, sameLoginId, verifyPin } from '../../src/domain/auth'
import { formatKoreanDate, todaySeoul } from '../../src/domain/date'
import { LOG_STATUS_LABEL } from '../../src/domain/counts'
import { OpError } from '../../src/domain/errors'
import { MAX_FAILURES } from '../../src/domain/loginLimit'
import * as ops from '../../src/domain/ops'
import { buildStudentBootstrap, toStudentView } from '../../src/domain/permissions'
import type { Scope } from '../../src/domain/recurrence'
import type { Database, Profile, Student } from '../../src/domain/types'
import type { Env } from './env'
import { forbidden, HttpError, notFound, unauthorized } from './errors'
import { GitHubStore } from './github'
import { signJwt, verifyJwt, type Claims } from './jwt'
import { DUMMY_HASH, parsePasswordHash } from './password'
import { clearLoginFailures, idState, ipBlocked, ipState, isLocked, recordLoginFailure } from './rateLimit'

const STUDENT_TTL = 30 * 24 * 60 * 60 // DECISION: D7 — 학생 30일
const ADMIN_TTL = 12 * 60 * 60 // 관리자 12시간
const SCOPES: readonly Scope[] = ['one', 'following', 'series']
const SCOPE_LABEL: Record<Scope, string> = { one: '이 일정만', following: '이후 전체', series: '반복 전체' }

// ───────── HTTP 도우미 ─────────

function corsHeaders(req: Request, env: Env): Record<string, string> {
  const origin = req.headers.get('Origin') ?? ''
  const allowed = (env.ALLOWED_ORIGIN ?? '').split(',').map((s) => s.trim()).filter(Boolean)
  const h: Record<string, string> = { Vary: 'Origin' }
  if (origin && allowed.includes(origin)) {
    h['Access-Control-Allow-Origin'] = origin
    h['Access-Control-Allow-Headers'] = 'Authorization, Content-Type'
    h['Access-Control-Allow-Methods'] = 'GET, POST, PATCH, DELETE, OPTIONS'
    h['Access-Control-Max-Age'] = '86400'
  }
  return h
}

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } })

async function body<T>(req: Request): Promise<T> {
  try {
    return (await req.json()) as T
  } catch {
    throw new HttpError(400, 'BAD_REQUEST', '요청 형식이 잘못됐어요.')
  }
}

async function auth(req: Request, env: Env): Promise<Claims> {
  const m = /^Bearer (.+)$/.exec(req.headers.get('Authorization') ?? '')
  const claims = m ? await verifyJwt(m[1], env.JWT_SECRET) : null
  if (!claims) throw unauthorized()
  return claims
}
async function admin(req: Request, env: Env) {
  const c = await auth(req, env)
  if (c.role !== 'admin') throw forbidden()
  return c
}

const adminProfile: Profile = { role: 'admin', id: 'admin', name: '선생님' }
const studentProfile = (s: Student): Profile => ({ role: 'student', id: s.id, name: s.name, student: toStudentView(s) })

/** 학생 토큰의 학생 (없거나 종료면 401) */
function activeStudent(db: Database, id: string): Student {
  const s = db.students.find((x) => x.id === id)
  if (!s || s.status === 'ended') throw unauthorized()
  return s
}

const nowIso = () => new Date().toISOString()
const md = (ymd: string) => `${Number(ymd.slice(5, 7))}/${Number(ymd.slice(8, 10))}`
const nameOf = (db: Database, id: string) => db.students.find((s) => s.id === id)?.name ?? id
function randomPin(len = 4) {
  return Array.from(crypto.getRandomValues(new Uint32Array(len)), (n) => String(n % 10)).join('')
}
/** 관리자에게 보내는 전체 데이터 — 비밀번호 해시는 빼고 */
const withoutPins = (db: Database): Database => ({ ...db, students: db.students.map((s) => ({ ...s, pin: null })) })

// ───────── 로그인 (SPEC 3.1) ─────────

async function login(req: Request, env: Env): Promise<Response> {
  const { loginId = '', password = '' } = await body<{ loginId?: string; password?: string }>(req)
  if (!loginId.trim() || !password) throw new HttpError(400, 'BAD_REQUEST', '아이디와 비밀번호를 입력해 주세요.')
  const ip = req.headers.get('CF-Connecting-IP') ?? 'local'
  const now = Date.now()
  const kv = env.LOGIN_LIMIT

  if (ipBlocked(await ipState(kv, ip), now)) throw new HttpError(429, 'IP_BLOCKED', '로그인 시도가 너무 많아요. 1시간 뒤에 다시 시도해 주세요.')
  if (isLocked(await idState(kv, loginId), now)) throw new HttpError(429, 'LOCKED', '15분 뒤에 다시 시도해 주세요.')

  let session: { claims: Omit<Claims, 'iat' | 'exp'>; ttl: number; profile: Profile } | null = null
  if (sameLoginId(loginId, env.ADMIN_ID ?? '')) {
    const hash = parsePasswordHash(env.ADMIN_PASSWORD_HASH)
    if (!hash) throw new HttpError(500, 'CONFIG', '관리자 비밀번호 해시(ADMIN_PASSWORD_HASH)가 설정되지 않았어요.')
    if (await verifyPin(password, hash)) session = { claims: { sub: 'admin', role: 'admin' }, ttl: ADMIN_TTL, profile: adminProfile }
  } else {
    const db = await new GitHubStore(env).load()
    const s = db.students.find((x) => sameLoginId(x.loginId, loginId))
    // 없는 아이디도 같은 계산을 거쳐 응답 시간으로 아이디 존재를 알 수 없게
    const ok = await verifyPin(password.trim(), s?.pin ?? DUMMY_HASH)
    if (s && ok) {
      if (s.status === 'ended') {
        await clearLoginFailures(kv, loginId)
        throw new HttpError(403, 'ENDED', '수강이 종료된 계정이에요. 선생님께 문의해 주세요.')
      }
      session = { claims: { sub: s.id, role: 'student' }, ttl: STUDENT_TTL, profile: studentProfile(s) }
    }
  }

  if (!session) {
    const st = await recordLoginFailure(kv, loginId, ip, now)
    if (isLocked(st, now)) throw new HttpError(429, 'LOCKED', '15분 뒤에 다시 시도해 주세요.')
    throw new HttpError(401, 'INVALID_CREDENTIALS', `아이디 또는 비밀번호가 맞지 않아요 (${st.count}/${MAX_FAILURES})`, { attempt: st.count })
  }
  await clearLoginFailures(kv, loginId)
  const token = await signJwt(session.claims, session.ttl, env.JWT_SECRET)
  return json({ token, role: session.claims.role, profile: session.profile, expiresAt: Date.now() + session.ttl * 1000 })
}

// ───────── 라우팅 ─────────

type Handler = (ctx: { req: Request; env: Env; params: string[]; url: URL }) => Promise<Response>
const routes: [string, RegExp, Handler][] = []
const on = (method: string, pattern: string, h: Handler) =>
  routes.push([method, new RegExp('^' + pattern.replace(/:id/g, '([\\w-]+)') + '$'), h])

const scopeOf = (url: URL): Scope => {
  const s = (url.searchParams.get('scope') ?? 'one') as Scope
  if (!SCOPES.includes(s)) throw new HttpError(400, 'BAD_REQUEST', '수정 범위(scope)가 잘못됐어요.')
  return s
}
const sessionTitle = (db: Database, id: string) => {
  const s = db.sessions.find((x) => x.id === id)
  if (!s) return id
  const who = s.groupId ? (db.groups.find((g) => g.id === s.groupId)?.name ?? '단체') : s.studentIds.map((x) => nameOf(db, x)).join(', ')
  return `${who} ${md(s.date)}`
}

on('POST', '/api/login', ({ req, env }) => login(req, env))

on('GET', '/api/settings', async ({ env }) => json((await new GitHubStore(env).load()).settings))

on('GET', '/api/me', async ({ req, env }) => {
  const c = await auth(req, env)
  if (c.role === 'admin') return json(adminProfile)
  return json(studentProfile(activeStudent(await new GitHubStore(env).load(), c.sub)))
})

// 첫 화면 묶음: 학생은 본인 것만(SPEC 3.3 필터), 관리자는 전체(비밀번호 해시 제외)
on('GET', '/api/bootstrap', async ({ req, env }) => {
  const c = await auth(req, env)
  const db = await new GitHubStore(env).load()
  if (c.role === 'admin') return json(withoutPins(db))
  activeStudent(db, c.sub)
  return json(buildStudentBootstrap(db, c.sub))
})

on('GET', '/api/export', async ({ req, env }) => {
  await admin(req, env)
  return json(await new GitHubStore(env).load())
})

// 일정
on('POST', '/api/sessions/bulk', async ({ req, env }) => {
  await admin(req, env)
  const { draft } = await body<{ draft: Parameters<typeof ops.createSessions>[1] }>(req)
  const created = await new GitHubStore(env).mutate(
    (db) => {
      const r = ops.createSessions(db, draft)
      return { db: r.db, result: { created: r.created, title: sessionTitle(r.db, r.created[0].id) } }
    },
    (r) => `일정 ${r.created.length}건 추가: ${r.title.replace(/ \d+\/\d+$/, '')}`,
  )
  return json(created.created)
})
on('PATCH', '/api/sessions/:id', async ({ req, env, params: [id], url }) => {
  await admin(req, env)
  const scope = scopeOf(url)
  const { patch } = await body<{ patch: ops.SessionPatch }>(req)
  await new GitHubStore(env).mutate((db) => ({ db: ops.updateSessions(db, id, scope, patch), result: sessionTitle(db, id) }), (t) => `일정 수정(${SCOPE_LABEL[scope]}): ${t}`)
  return json({ ok: true })
})
on('DELETE', '/api/sessions/:id', async ({ req, env, params: [id], url }) => {
  await admin(req, env)
  const scope = scopeOf(url)
  await new GitHubStore(env).mutate((db) => ({ db: ops.deleteSessions(db, id, scope), result: sessionTitle(db, id) }), (t) => `일정 삭제(${SCOPE_LABEL[scope]}): ${t}`)
  return json({ ok: true })
})
on('POST', '/api/sessions/batch', async ({ req, env }) => {
  await admin(req, env)
  const { ids, op } = await body<{ ids: string[]; op: ops.BatchOp }>(req)
  const label = op.op === 'delete' ? '삭제' : op.op === 'move' ? `날짜 이동 ${op.days > 0 ? '+' : ''}${op.days}일` : `시간 변경 ${op.start}`
  await new GitHubStore(env).mutate((db) => ({ db: ops.batchSessions(db, ids, op), result: null }), () => `일정 ${ids.length}건 ${label}`)
  return json({ ok: true })
})
on('POST', '/api/sessions/:id/attendance', async ({ req, env, params: [id] }) => {
  await admin(req, env)
  const { entries } = await body<{ entries: ops.AttendanceEntry[] }>(req)
  await new GitHubStore(env).mutate(
    (db) => ({
      db: entries.length ? ops.applyAttendance(db, id, entries, nowIso()) : ops.resetAttendance(db, id),
      result: sessionTitle(db, id),
    }),
    (t) =>
      entries.length
        ? `수업 처리: ${t} ${[...new Set(entries.map((e) => LOG_STATUS_LABEL[e.status]))].join('·')}`
        : `수업 처리 취소: ${t}`,
  )
  return json({ ok: true })
})

// 학생
on('POST', '/api/students', async ({ req, env }) => {
  await admin(req, env)
  const { input } = await body<{ input: ops.StudentInput }>(req)
  const pin = ops.pinFromPhones(input.phone, input.guardianPhone) ?? randomPin()
  const hash = await hashPin(pin)
  const student = await new GitHubStore(env).mutate(
    (db) => {
      const r = ops.createStudent(db, input, hash, nowIso())
      return { db: r.db, result: r.student }
    },
    (s) => `학생 추가: ${s.name}`,
  )
  return json({ student: { ...student, pin: null }, pin })
})
on('PATCH', '/api/students/:id', async ({ req, env, params: [id] }) => {
  await admin(req, env)
  const { input } = await body<{ input: ops.StudentInput }>(req)
  await new GitHubStore(env).mutate((db) => ({ db: ops.updateStudent(db, id, input, nowIso()), result: input.name }), (n) => `학생 수정: ${n}`)
  return json({ ok: true })
})
on('DELETE', '/api/students/:id', async ({ req, env, params: [id] }) => {
  await admin(req, env)
  await new GitHubStore(env).mutate((db) => ({ db: ops.deleteStudent(db, id), result: nameOf(db, id) }), (n) => `학생 삭제: ${n}`)
  return json({ ok: true })
})
on('POST', '/api/students/:id/reset-pin', async ({ req, env, params: [id] }) => {
  await admin(req, env)
  const { mode } = await body<{ mode: 'phone' | 'random' }>(req)
  const store = new GitHubStore(env)
  const s = (await store.load()).students.find((x) => x.id === id)
  if (!s) throw new OpError('NOT_FOUND', '학생을 찾을 수 없어요.')
  const pin = mode === 'phone' ? ops.pinFromPhones(s.phone, s.guardianPhone) : randomPin()
  if (!pin) throw new OpError('NO_PHONE', '연락처가 없어서 뒤 4자리로 만들 수 없어요. 임의 번호로 만들어 주세요.')
  const hash = await hashPin(pin)
  await store.mutate((db) => ({ db: ops.setStudentPin(db, id, hash, nowIso()), result: s.name }), (n) => `비밀번호 재설정: ${n}`)
  await clearLoginFailures(env.LOGIN_LIMIT, s.loginId)
  return json({ pin })
})

// 단체반
on('POST', '/api/groups', async ({ req, env }) => {
  await admin(req, env)
  const { input } = await body<{ input: ops.GroupInput }>(req)
  const group = await new GitHubStore(env).mutate(
    (db) => {
      const r = ops.createGroup(db, input)
      return { db: r.db, result: r.group }
    },
    (g) => `단체반 추가: ${g.name}`,
  )
  return json(group)
})
on('PATCH', '/api/groups/:id', async ({ req, env, params: [id] }) => {
  await admin(req, env)
  const b = await body<{ input?: ops.GroupInput; applyToFuture?: boolean; status?: 'active' | 'inactive' }>(req)
  const store = new GitHubStore(env)
  if (b.status) {
    await store.mutate(
      (db) => ({ db: ops.setGroupStatus(db, id, b.status!), result: db.groups.find((g) => g.id === id)?.name ?? id }),
      (n) => `단체반 ${b.status === 'inactive' ? '사용 안 함' : '다시 사용'}: ${n}`,
    )
  } else if (b.input) {
    const today = todaySeoul()
    await store.mutate(
      (db) => ({ db: ops.updateGroup(db, id, b.input!, !!b.applyToFuture, today), result: b.input!.name }),
      (n) => `단체반 수정: ${n}${b.applyToFuture ? ` (${formatKoreanDate(today)} 이후 일정 반영)` : ''}`,
    )
  } else throw new HttpError(400, 'BAD_REQUEST', '요청 형식이 잘못됐어요.')
  return json({ ok: true })
})
on('DELETE', '/api/groups/:id', async ({ req, env, params: [id] }) => {
  await admin(req, env)
  await new GitHubStore(env).mutate((db) => ({ db: ops.deleteGroup(db, id), result: db.groups.find((g) => g.id === id)?.name ?? id }), (n) => `단체반 삭제: ${n}`)
  return json({ ok: true })
})

// 회차 충전
on('POST', '/api/credits', async ({ req, env }) => {
  await admin(req, env)
  const { input } = await body<{ input: Parameters<typeof ops.addCredit>[1] }>(req)
  await new GitHubStore(env).mutate((db) => ({ db: ops.addCredit(db, input), result: nameOf(db, input.studentId) }), (n) => `회차 충전: ${n} ${input.count > 0 ? '+' : ''}${input.count}회`)
  return json({ ok: true })
})
on('DELETE', '/api/credits/:id', async ({ req, env, params: [id] }) => {
  await admin(req, env)
  await new GitHubStore(env).mutate(
    (db) => {
      const c = db.credits.find((x) => x.id === id)
      return { db: ops.deleteCredit(db, id), result: c ? `${nameOf(db, c.studentId)} ${c.count}회` : id }
    },
    (t) => `회차 충전 삭제: ${t}`,
  )
  return json({ ok: true })
})

// 수업 기록 (수동)
const saveLog: Handler = async ({ req, env, params: [id] }) => {
  await admin(req, env)
  const { input } = await body<{ input: ops.LogInput }>(req)
  await new GitHubStore(env).mutate(
    (db) => ({ db: ops.saveLog(db, id ?? null, input, nowIso()), result: `${nameOf(db, input.studentId)} ${md(input.date)}` }),
    (t) => `수업 기록 ${id ? '수정' : '추가'}: ${t}`,
  )
  return json({ ok: true })
}
on('POST', '/api/logs', saveLog)
on('PATCH', '/api/logs/:id', saveLog)
on('DELETE', '/api/logs/:id', async ({ req, env, params: [id] }) => {
  await admin(req, env)
  await new GitHubStore(env).mutate(
    (db) => {
      const l = db.lessonLogs.find((x) => x.id === id)
      return { db: ops.deleteLog(db, id), result: l ? `${nameOf(db, l.studentId)} ${md(l.date)}` : id }
    },
    (t) => `수업 기록 삭제: ${t}`,
  )
  return json({ ok: true })
})

// 레슨곡
const saveSong: Handler = async ({ req, env, params: [id] }) => {
  await admin(req, env)
  const { input } = await body<{ input: ops.SongInput }>(req)
  const newId = await new GitHubStore(env).mutate(
    (db) => {
      const r = ops.saveSong(db, id ?? null, input, nowIso())
      return { db: r.db, result: r.id }
    },
    () => `레슨곡 ${id ? '수정' : '추가'}: ${input.title.trim()}`,
  )
  return json({ id: newId })
}
on('POST', '/api/songs', saveSong)
on('PATCH', '/api/songs/:id', saveSong)
on('DELETE', '/api/songs/:id', async ({ req, env, params: [id] }) => {
  await admin(req, env)
  await new GitHubStore(env).mutate((db) => ({ db: ops.deleteSong(db, id), result: db.songs.find((s) => s.id === id)?.title ?? id }), (t) => `레슨곡 삭제: ${t}`)
  return json({ ok: true })
})

// 설정
on('PATCH', '/api/settings', async ({ req, env }) => {
  await admin(req, env)
  const { patch } = await body<{ patch: Parameters<typeof ops.updateSettings>[1] }>(req)
  await new GitHubStore(env).mutate((db) => ({ db: ops.updateSettings(db, patch), result: null }), () => '설정 변경')
  return json({ ok: true })
})

// ───────── 진입점 ─────────

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const cors = corsHeaders(req, env)
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
    const url = new URL(req.url)
    let res: Response
    try {
      const hit = routes.find(([m, re]) => m === req.method && re.test(url.pathname))
      if (!hit) throw notFound()
      const params = hit[1].exec(url.pathname)!.slice(1)
      res = await hit[2]({ req, env, params, url })
    } catch (e) {
      if (e instanceof HttpError) res = json({ error: { code: e.code, message: e.message, ...e.extra } }, e.status)
      else if (e instanceof OpError) res = json({ error: { code: e.code, message: e.message } }, 400)
      else {
        console.error(e)
        res = json({ error: { code: 'INTERNAL', message: '서버에서 문제가 생겼어요. 잠시 후 다시 시도해 주세요.' } }, 500)
      }
    }
    for (const [k, v] of Object.entries(cors)) res.headers.set(k, v)
    return res
  },
}
