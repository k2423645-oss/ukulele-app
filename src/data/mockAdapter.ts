// 로컬 프로토타입용 어댑터 (VITE_DATA_MODE=mock).
// seed/*.json 으로 시작하고, 변경은 브라우저 localStorage 에 저장한다 (새로고침해도 유지).
// ⚠️ 여기의 검증은 흉내일 뿐 보안이 아니다. 실제 인증·권한 필터링은 Worker에서 한다 (SPEC 3.3).
import { hashPin, sameLoginId, verifyPin } from '../domain/auth'
import { todaySeoul } from '../domain/date'
import { OpError } from '../domain/errors'
import { emptyFailState, isLocked, MAX_FAILURES, recordFailure, type FailState } from '../domain/loginLimit'
import * as ops from '../domain/ops'
import { buildStudentBootstrap, toStudentView } from '../domain/permissions'
import type { Database, Group, GroupStatus, Profile, Settings, Student, StudentBootstrap } from '../domain/types'
import { AuthError, LoginError, type AuthSession, type DataAdapter } from './adapter'
import { migrate } from './migrate'
import { seedDatabase } from './seed'

// 프로토타입 전용 관리자 계정. 운영(Worker)에서는 Secret ADMIN_ID / ADMIN_PASSWORD_HASH 를 쓴다.
const MOCK_ADMIN_ID = 'admin'
const MOCK_ADMIN_PASSWORD = '1234'

const STUDENT_TTL = 30 * 24 * 60 * 60 * 1000 // DECISION: D7 — 학생 로그인 유지 30일
const ADMIN_TTL = 12 * 60 * 60 * 1000
const FAIL_KEY = 'mock:loginFail:'
const DB_KEY = 'mock:db'
const LATENCY_MS = 200

// ───────── 저장소 (localStorage) ─────────

function loadDb(): Database {
  try {
    const raw = localStorage.getItem(DB_KEY)
    if (raw) {
      // 이전 버전 저장본은 현재 스키마로 올려서 계속 쓴다 (모르는 버전이면 seed 로)
      const migrated = migrate(JSON.parse(raw) as Database)
      if (migrated) return migrated
    }
  } catch {
    /* 깨진 저장본 → seed */
  }
  return seedDatabase()
}

let db: Database = loadDb()

function commit(next: Database) {
  db = next
  localStorage.setItem(DB_KEY, JSON.stringify(db))
}

const delay = () => new Promise((r) => setTimeout(r, LATENCY_MS))
const nowIso = () => new Date().toISOString()

// ───────── 로그인 제한 ─────────

function readFail(id: string): FailState {
  try {
    return JSON.parse(localStorage.getItem(FAIL_KEY + id.trim().toLowerCase()) ?? '') as FailState
  } catch {
    return emptyFailState()
  }
}
function writeFail(id: string, s: FailState | null) {
  const k = FAIL_KEY + id.trim().toLowerCase()
  if (s) localStorage.setItem(k, JSON.stringify(s))
  else localStorage.removeItem(k)
}

// ───────── 가짜 토큰: base64(JSON), 서명 없음 — 목업 전용 ─────────

type TokenPayload = { sub: string; role: string; exp: number }
function makeToken(payload: TokenPayload) {
  return 'mock.' + btoa(unescape(encodeURIComponent(JSON.stringify(payload))))
}
function readToken(token: string): TokenPayload | null {
  if (!token.startsWith('mock.')) return null
  try {
    return JSON.parse(decodeURIComponent(escape(atob(token.slice(5)))))
  } catch {
    return null
  }
}
function requireAdmin(token: string) {
  const p = readToken(token)
  if (!p || p.exp < Date.now() || p.role !== 'admin') throw new AuthError('로그인이 필요해요')
}

function studentProfile(s: Student): Profile {
  return { role: 'student', id: s.id, name: s.name, student: toStudentView(s) }
}
const adminProfile: Profile = { role: 'admin', id: 'admin', name: '선생님' }

function randomPin(len = 4): string {
  const a = crypto.getRandomValues(new Uint32Array(len))
  return Array.from(a, (n) => String(n % 10)).join('')
}

/** 관리자 쓰기 공통: 권한 확인 → 연산 → 저장 */
async function write(token: string, fn: (db: Database) => Database) {
  await delay()
  requireAdmin(token)
  commit(fn(db))
}

export class MockAdapter implements DataAdapter {
  async login(loginId: string, password: string): Promise<AuthSession> {
    await delay()
    const fail = readFail(loginId)
    const now = Date.now()
    if (isLocked(fail, now)) throw new LoginError('LOCKED', '15분 뒤에 다시 시도해 주세요.')

    const onFail = (): never => {
      const next = recordFailure(fail, now)
      writeFail(loginId, next)
      if (isLocked(next, now)) throw new LoginError('LOCKED', '15분 뒤에 다시 시도해 주세요.')
      throw new LoginError('INVALID_CREDENTIALS', `아이디 또는 비밀번호가 맞지 않아요 (${next.count}/${MAX_FAILURES})`, next.count)
    }

    if (sameLoginId(loginId, MOCK_ADMIN_ID)) {
      if (password !== MOCK_ADMIN_PASSWORD) return onFail()
      writeFail(loginId, null)
      return { token: makeToken({ sub: 'admin', role: 'admin', exp: now + ADMIN_TTL }), role: 'admin', profile: adminProfile, expiresAt: now + ADMIN_TTL }
    }

    const student = db.students.find((s) => sameLoginId(s.loginId, loginId))
    if (!student || !(await verifyPin(password.trim(), student.pin))) return onFail()
    writeFail(loginId, null)
    if (student.status === 'ended') {
      throw new LoginError('ENDED', '수강이 종료된 계정이에요. 선생님께 문의해 주세요.')
    }
    const exp = now + STUDENT_TTL
    return { token: makeToken({ sub: student.id, role: 'student', exp }), role: 'student', profile: studentProfile(student), expiresAt: exp }
  }

  async me(token: string): Promise<Profile | null> {
    const p = readToken(token)
    if (!p || p.exp < Date.now()) return null
    if (p.role === 'admin') return adminProfile
    const s = db.students.find((x) => x.id === p.sub)
    if (!s || s.status === 'ended') return null
    return studentProfile(s)
  }

  async getSettings(): Promise<Settings> {
    return structuredClone(db.settings)
  }

  async getStudentBootstrap(token: string): Promise<StudentBootstrap> {
    await delay()
    const p = readToken(token)
    if (!p || p.exp < Date.now() || p.role !== 'student') throw new AuthError('로그인이 필요해요')
    const b = buildStudentBootstrap(db, p.sub)
    if (!b || b.student.status === 'ended') throw new AuthError('로그인이 필요해요')
    return structuredClone(b)
  }

  // ───────── 관리자 ─────────

  async getAdminData(token: string): Promise<Database> {
    await delay()
    requireAdmin(token)
    return structuredClone(db)
  }

  async exportData(token: string): Promise<Database> {
    requireAdmin(token)
    return structuredClone(db)
  }

  async createSessions(token: string, draft: Parameters<typeof ops.createSessions>[1]) {
    let created: ReturnType<typeof ops.createSessions>['created'] = []
    await write(token, (d) => {
      const r = ops.createSessions(d, draft)
      created = r.created
      return r.db
    })
    return created
  }

  async updateSession(token: string, id: string, scope: ops.Scope, patch: ops.SessionPatch) {
    await write(token, (d) => ops.updateSessions(d, id, scope, patch))
  }

  async deleteSession(token: string, id: string, scope: ops.Scope) {
    await write(token, (d) => ops.deleteSessions(d, id, scope))
  }

  async batchSessions(token: string, ids: string[], op: ops.BatchOp) {
    await write(token, (d) => ops.batchSessions(d, ids, op))
  }

  async saveAttendance(token: string, sessionId: string, entries: ops.AttendanceEntry[]) {
    await write(token, (d) => (entries.length ? ops.applyAttendance(d, sessionId, entries, nowIso()) : ops.resetAttendance(d, sessionId)))
  }

  async createStudent(token: string, input: ops.StudentInput) {
    const pin = ops.pinFromPhones(input.phone, input.guardianPhone) ?? randomPin()
    const hash = await hashPin(pin)
    let student!: Student
    await write(token, (d) => {
      const r = ops.createStudent(d, input, hash, nowIso())
      student = r.student
      return r.db
    })
    return { student: structuredClone(student), pin }
  }

  async updateStudent(token: string, id: string, input: ops.StudentInput) {
    await write(token, (d) => ops.updateStudent(d, id, input, nowIso()))
  }

  async deleteStudent(token: string, id: string) {
    await write(token, (d) => ops.deleteStudent(d, id))
  }

  async resetPin(token: string, id: string, mode: 'phone' | 'random') {
    const s = db.students.find((x) => x.id === id)
    if (!s) throw new OpError('NOT_FOUND', '학생을 찾을 수 없어요.')
    const pin = mode === 'phone' ? ops.pinFromPhones(s.phone, s.guardianPhone) : randomPin()
    if (!pin) throw new OpError('NO_PHONE', '연락처가 없어서 뒤 4자리로 만들 수 없어요. 임의 번호로 만들어 주세요.')
    const hash = await hashPin(pin)
    await write(token, (d) => ops.setStudentPin(d, id, hash, nowIso()))
    writeFail(s.loginId, null) // 잠금도 풀어 준다
    return { pin }
  }

  async createGroup(token: string, input: ops.GroupInput) {
    let group!: Group
    await write(token, (d) => {
      const r = ops.createGroup(d, input)
      group = r.group
      return r.db
    })
    return structuredClone(group)
  }

  async updateGroup(token: string, id: string, input: ops.GroupInput, applyToFuture: boolean) {
    await write(token, (d) => ops.updateGroup(d, id, input, applyToFuture, todaySeoul()))
  }

  async setGroupStatus(token: string, id: string, status: GroupStatus) {
    await write(token, (d) => ops.setGroupStatus(d, id, status))
  }

  async deleteGroup(token: string, id: string) {
    await write(token, (d) => ops.deleteGroup(d, id))
  }

  async addCredit(token: string, input: Parameters<typeof ops.addCredit>[1]) {
    await write(token, (d) => ops.addCredit(d, input))
  }

  async deleteCredit(token: string, id: string) {
    await write(token, (d) => ops.deleteCredit(d, id))
  }

  async saveLog(token: string, id: string | null, input: ops.LogInput) {
    await write(token, (d) => ops.saveLog(d, id, input, nowIso()))
  }

  async deleteLog(token: string, id: string) {
    await write(token, (d) => ops.deleteLog(d, id))
  }

  async saveSong(token: string, id: string | null, input: ops.SongInput) {
    let newId = id ?? ''
    await write(token, (d) => {
      const r = ops.saveSong(d, id, input, nowIso())
      newId = r.id
      return r.db
    })
    return newId
  }

  async deleteSong(token: string, id: string) {
    await write(token, (d) => ops.deleteSong(d, id))
  }

  async updateSettings(token: string, patch: Partial<Settings>) {
    await write(token, (d) => ops.updateSettings(d, patch))
  }

  async resetSampleData(token: string) {
    await write(token, () => seedDatabase())
  }
}

export const createAdapter = (): DataAdapter => new MockAdapter()
