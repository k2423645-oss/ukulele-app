// 운영 어댑터 — GitHub 전용 모드 (SPEC 2·3·7장)
// 데이터 저장소(공개)에는 암호화 파일만: meta.json(평문, 개인정보 없음) · admin.enc · students/<fileId>.enc
// - 학생: 토큰 없이 자기 파일 하나만 내려받아 해독
// - 관리자: admin.enc 해독. 저장은 이 기기에 등록한 GitHub 토큰으로, 바뀐 파일만 한 커밋(메시지 "update data")
//   화면은 이 기기 데이터로 즉시 바뀌고, 업로드는 백그라운드 큐에서 (이어지는 수정은 한 커밋으로)
import {
  ADMIN_PATH,
  adminIdHash,
  decryptJson,
  DecryptError,
  DEFAULT_ITERATIONS,
  deriveAdminKey,
  deriveStudentAccess,
  encryptJson,
  META_PATH,
  MIN_ADMIN_PASSWORD,
  newMeta,
  studentPath,
  type EncFile,
  type Meta,
} from '../domain/crypto'
import { todaySeoul } from '../domain/date'
import { OpError } from '../domain/errors'
import { cleanGithubToken, connectionMessage } from '../domain/githubToken'
import * as ops from '../domain/ops'
import { cleanRequestsKey } from '../domain/requests'
import { DEFAULT_SETTINGS, normalizeSettings } from '../domain/settings'
import type { SessionDraft } from '../domain/recurrence'
import type { Credit, Database, GroupStatus, Profile, Settings, StudentBootstrap } from '../domain/types'
import { planStudentFiles, syncAccess, type AdminVault, type VaultSecrets } from '../domain/vault'
import { AuthError, LoginError, type AuthSession, type DataAdapter, type GitHubFeatures, type ImportFiles, type SaveState, type SaveSync } from './adapter'
import { migrate } from './migrate'
import { noTiming, Timing } from './saveTiming'

const REPO = import.meta.env.VITE_DATA_REPO as string
const API = (import.meta.env.VITE_GITHUB_API as string).replace(/\/$/, '')
const RAW = (import.meta.env.VITE_GITHUB_RAW as string).replace(/\/$/, '')
const BRANCH = 'main'
const COMMIT_MESSAGE = 'update data' // 내용을 짐작할 수 없게 항상 같은 문구 (SPEC 2.2)
const MAX_ATTEMPTS = 3

const STUDENT_TTL = 30 * 24 * 60 * 60 * 1000 // DECISION: D7 — 30일
const ADMIN_TTL = 12 * 60 * 60 * 1000
const DEVICE_TOKEN_KEY = 'gh:deviceToken' // 관리자 키로 암호화한 GitHub 토큰 (이 기기에만)
const SETTINGS_CACHE_KEY = 'gh:settings' // 로그인 화면 앱 이름용 (개인정보 없음)
const DEVICE_TOKEN_AAD = 'device-github-token'

// ───────── 로그인 정보 (AuthContext 가 그대로 저장하는 문자열) ─────────

type Session =
  | { role: 'admin'; key: string; exp: number }
  | { role: 'student'; key: string; fileId: string; studentId: string; name: string; exp: number }

const encodeSession = (s: Session) => 'gh.' + btoa(unescape(encodeURIComponent(JSON.stringify(s))))
function decodeSession(token: string): Session | null {
  if (!token.startsWith('gh.')) return null
  try {
    const s = JSON.parse(decodeURIComponent(escape(atob(token.slice(3))))) as Session
    return s.exp > Date.now() ? s : null
  } catch {
    return null
  }
}
function adminSession(token: string) {
  const s = decodeSession(token)
  if (!s || s.role !== 'admin') throw new AuthError('다시 로그인해 주세요.')
  return s
}

// ───────── 공개 읽기 (토큰 없이) ─────────

/** 브랜치 최신 커밋 sha. 실패하면 null (→ 브랜치 이름으로 읽기, CDN 캐시로 최대 약 5분 늦을 수 있음) */
async function latestSha(githubToken?: string): Promise<string | null> {
  try {
    const res = await fetch(`${API}/repos/${REPO}/commits/${BRANCH}`, {
      headers: { Accept: 'application/vnd.github.sha', ...(githubToken ? { Authorization: `Bearer ${githubToken}` } : {}) },
      cache: 'no-cache', // ETag 로 다시 확인 (바뀌지 않았으면 304 — 무인증 한도에 세지 않음)
    })
    if (!res.ok) return null
    const sha = (await res.text()).trim()
    return /^[0-9a-f]{40}$/.test(sha) ? sha : null
  } catch {
    return null
  }
}

/** 공개 주소에서 파일 읽기. 없으면 null */
async function readRaw(path: string, sha: string | null): Promise<string | null> {
  let res: Response
  try {
    // 커밋 sha 로 고정한 주소는 내용이 바뀌지 않으므로 캐시를 써도 항상 그 버전
    res = await fetch(`${RAW}/${REPO}/${sha ?? BRANCH}/${path}`, { cache: sha ? 'default' : 'no-cache' })
  } catch {
    throw new OpError('NETWORK', connectionMessage(navigator.onLine))
  }
  if (res.status === 404) return null
  if (!res.ok) throw new OpError('STORAGE', '데이터를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.')
  return res.text()
}

async function readMeta(sha: string | null): Promise<Meta | null> {
  const t = await readRaw(META_PATH, sha)
  return t ? (JSON.parse(t) as Meta) : null
}

async function readEnc(path: string, sha: string | null): Promise<EncFile | null> {
  const t = await readRaw(path, sha)
  return t ? (JSON.parse(t) as EncFile) : null
}

function cacheSettings(s: Settings) {
  localStorage.setItem(SETTINGS_CACHE_KEY, JSON.stringify({ appName: s.appName, labels: s.labels }))
}

// ───────── 관리자 데이터 ─────────

async function loadVault(adminKey: string, sha: string | null): Promise<{ meta: Meta; vault: AdminVault }> {
  const meta = await readMeta(sha)
  const file = await readEnc(ADMIN_PATH, sha)
  if (!meta || !file) throw new OpError('NOT_SET_UP', '데이터 저장소가 아직 설정되지 않았어요.')
  const raw = await decryptJson<AdminVault>(adminKey, ADMIN_PATH, file)
  const db = migrate(raw.db)
  if (!db) throw new OpError('SCHEMA', '데이터 버전이 앱보다 새로워요. 앱을 새로고침해 주세요.')
  return { meta, vault: { db, access: raw.access ?? {}, secrets: raw.secrets ?? {} } }
}

// ───────── GitHub 쓰기 (토큰 필요) ─────────

class ConflictError extends Error {}

async function gh<T>(githubToken: string, path: string, init: RequestInit = {}): Promise<T> {
  let res: Response
  try {
    res = await fetch(`${API}/repos/${REPO}${path}`, {
      ...init,
      // GitHub 응답에는 "60초 캐시해도 됨"(max-age=60)이 붙어 있다. 브라우저 캐시를 쓰면 저장 직후 옛 ref 를 받아
      // 다음 저장이 fast-forward 가 아니게 되고 "동시에 저장" 오류가 60초 동안 난다 → 항상 새로 받기
      cache: 'no-store',
      headers: {
        Authorization: `Bearer ${githubToken}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      },
    })
  } catch {
    throw new OpError('NETWORK', connectionMessage(navigator.onLine))
  }
  if ((res.status === 409 || res.status === 422) && path.startsWith('/git/refs/')) throw new ConflictError()
  if (res.status === 401 || res.status === 403)
    throw new OpError('TOKEN', 'GitHub 토큰이 만료됐거나 권한이 없어요. 설정에서 토큰을 다시 등록해 주세요.')
  if (!res.ok) throw new OpError('STORAGE', '저장소에 저장하지 못했어요. 잠시 후 다시 시도해 주세요.')
  return (await res.json()) as T
}

interface TreeEntry {
  path: string
  mode: '100644'
  type: 'blob'
  content?: string
  sha?: null
}

/** 브랜치 끝 커밋 (tree 는 모르면 null → 올릴 때 한 번 읽음) */
interface Head {
  sha: string
  tree: string | null
}

/** 브랜치 최신 커밋. 토큰이 있으면 git ref(캐시 없이, 쓰기와 같은 기준), 없으면 공개 API */
async function headSha(githubToken: string | null): Promise<string | null> {
  if (!githubToken) return latestSha()
  return (await gh<{ object: { sha: string } }>(githubToken, `/git/ref/heads/${BRANCH}`)).object.sha
}

/**
 * 파일들을 head 위에 한 커밋으로 (sha: null = 삭제): tree 만들기 → commit 만들기 → ref 옮기기 (요청 3개).
 * 그사이 브랜치가 움직였으면 ref 옮기기가 fast-forward 가 아니라서 ConflictError
 */
async function commitTree(githubToken: string, head: Head, files: TreeEntry[], tm: Pick<Timing, 'step' | 'info'> = noTiming): Promise<Head> {
  const baseTree =
    head.tree ?? (await tm.step('GitHub: commit 읽기', () => gh<{ tree: { sha: string } }>(githubToken, `/git/commits/${head.sha}`))).tree.sha
  const body = JSON.stringify({ base_tree: baseTree, tree: files })
  tm.info('tree 요청 KB', Math.round(body.length / 1024))
  const tree = await tm.step('GitHub: tree 만들기(파일 내용 포함)', () => gh<{ sha: string }>(githubToken, '/git/trees', { method: 'POST', body }))
  const commit = await tm.step('GitHub: commit 만들기', () =>
    gh<{ sha: string }>(githubToken, '/git/commits', {
      method: 'POST',
      body: JSON.stringify({ message: COMMIT_MESSAGE, tree: tree.sha, parents: [head.sha] }),
    }),
  )
  await tm.step('GitHub: ref 옮기기', () =>
    gh(githubToken, `/git/refs/heads/${BRANCH}`, { method: 'PATCH', body: JSON.stringify({ sha: commit.sha, force: false }) }),
  )
  return { sha: commit.sha, tree: tree.sha }
}

const fileEntry = (path: string, data: unknown): TreeEntry => ({ path, mode: '100644', type: 'blob', content: JSON.stringify(data) + '\n' })
const removeEntry = (path: string): TreeEntry => ({ path, mode: '100644', type: 'blob', sha: null })

/** admin.enc + 바뀐 학생 파일만 암호화해서 트리 항목으로 */
async function encryptVault(
  adminKey: string,
  meta: Meta,
  prev: AdminVault | null,
  db: Database,
  onProgress?: (d: number, t: number) => void,
  tm: Pick<Timing, 'step' | 'info'> = noTiming,
  secrets: VaultSecrets = prev?.secrets ?? {},
) {
  const derive = (id: string, pin: string, m: Meta) => tm.step('학생 키 계산(PBKDF2)', () => deriveStudentAccess(id, pin, m))
  const vault: AdminVault = { db, access: await syncAccess(db, prev?.access ?? {}, meta, onProgress, derive), secrets }
  const plan = await tm.step('바뀐 학생 파일 고르기', () => planStudentFiles(prev, vault))
  const entries: TreeEntry[] = [fileEntry(ADMIN_PATH, await tm.step('암호화(admin.enc)', () => encryptJson(adminKey, ADMIN_PATH, vault)))]
  tm.info('다시 올린 학생 파일 수', plan.write.length)
  for (const w of plan.write) entries.push(fileEntry(w.path, await tm.step('암호화(학생 파일)', () => encryptJson(w.key, w.path, w.bundle))))
  for (const p of plan.remove) entries.push(removeEntry(p))
  return { vault, entries }
}

/** 이 기기의 GitHub 토큰 (관리자 키로 암호화해 보관) */
async function deviceToken(adminKey: string): Promise<string | null> {
  const raw = localStorage.getItem(DEVICE_TOKEN_KEY)
  if (!raw) return null
  try {
    return await decryptJson<string>(adminKey, DEVICE_TOKEN_AAD, JSON.parse(raw) as EncFile)
  } catch {
    return null // 관리자 비밀번호가 바뀌었거나 다른 저장소의 토큰
  }
}

const readOnly = () =>
  new OpError('READ_ONLY', '이 기기는 읽기 전용이에요. 설정 → "이 기기에서 저장하기"에서 GitHub 토큰을 등록하면 저장할 수 있어요.')
const conflictError = () => new OpError('CONFLICT', '다른 곳에서 동시에 저장하고 있어요. 잠시 후 다시 시도해 주세요.')

// ───────── 변경 연산 (다시 적용할 수 있게 이름 + 인자로 기록) ─────────
// 시각·임의 비밀번호처럼 그때그때 달라지는 값은 인자에 넣어 두어, 다른 기기 저장 위에 다시 적용해도 같은 결과가 되게 한다.
// ID 는 "기존 최대 번호 + 1" 이라 같은 데이터 위에서는 항상 같다.

const OPS = {
  createSessions: (db: Database, draft: SessionDraft) => {
    const r = ops.createSessions(db, draft)
    return { db: r.db, result: r.created }
  },
  updateSession: (db: Database, id: string, scope: ops.Scope, patch: ops.SessionPatch) => ({ db: ops.updateSessions(db, id, scope, patch), result: undefined }),
  deleteSession: (db: Database, id: string, scope: ops.Scope) => ({ db: ops.deleteSessions(db, id, scope), result: undefined }),
  batchSessions: (db: Database, ids: string[], op: ops.BatchOp) => ({ db: ops.batchSessions(db, ids, op), result: undefined }),
  saveAttendance: (db: Database, sessionId: string, entries: ops.AttendanceEntry[], now: string) => ({
    db: entries.length ? ops.applyAttendance(db, sessionId, entries, now) : ops.resetAttendance(db, sessionId),
    result: undefined,
  }),
  createStudent: (db: Database, input: ops.StudentInput, pin: string, now: string) => {
    const r = ops.createStudent(db, input, pin, now)
    return { db: r.db, result: { student: r.student, pin } }
  },
  updateStudent: (db: Database, id: string, input: ops.StudentInput, now: string) => ({ db: ops.updateStudent(db, id, input, now), result: undefined }),
  deleteStudent: (db: Database, id: string) => ({ db: ops.deleteStudent(db, id), result: undefined }),
  setStudentPin: (db: Database, id: string, pin: string, now: string) => ({ db: ops.setStudentPin(db, id, pin, now), result: { pin } }),
  createGroup: (db: Database, input: ops.GroupInput) => {
    const r = ops.createGroup(db, input)
    return { db: r.db, result: r.group }
  },
  updateGroup: (db: Database, id: string, input: ops.GroupInput, applyToFuture: boolean, today: string) => ({
    db: ops.updateGroup(db, id, input, applyToFuture, today),
    result: undefined,
  }),
  setGroupStatus: (db: Database, id: string, status: GroupStatus) => ({ db: ops.setGroupStatus(db, id, status), result: undefined }),
  deleteGroup: (db: Database, id: string) => ({ db: ops.deleteGroup(db, id), result: undefined }),
  addCredit: (db: Database, input: Omit<Credit, 'id'>) => ({ db: ops.addCredit(db, input), result: undefined }),
  deleteCredit: (db: Database, id: string) => ({ db: ops.deleteCredit(db, id), result: undefined }),
  saveLog: (db: Database, id: string | null, input: ops.LogInput, now: string) => ({ db: ops.saveLog(db, id, input, now), result: undefined }),
  deleteLog: (db: Database, id: string) => ({ db: ops.deleteLog(db, id), result: undefined }),
  saveMaterial: (db: Database, id: string | null, input: ops.MaterialInput, now: string) => {
    const r = ops.saveMaterial(db, id, input, now)
    return { db: r.db, result: r.id }
  },
  deleteMaterial: (db: Database, id: string) => ({ db: ops.deleteMaterial(db, id), result: undefined }),
  updateSettings: (db: Database, patch: Partial<Settings>) => ({ db: ops.updateSettings(db, patch), result: undefined }),
}
type Ops = typeof OPS
type Tail<T extends unknown[]> = T extends [unknown, ...infer R] ? R : never
type OpArgs<K extends keyof Ops> = Tail<Parameters<Ops[K]>>
type DbRecord = { [K in keyof Ops]: { kind: K; args: OpArgs<K> } }[keyof Ops]
/** 관리자 비밀 값 바꾸기 (Database 밖, admin.enc 의 secrets) */
type SecretRecord = { kind: 'setRequestsKey'; args: [string | null] }
type OpRecord = DbRecord | SecretRecord

/** 화면이 보는 상태 = DB + 관리자 비밀 값 */
interface State {
  db: Database
  secrets: VaultSecrets
}

function applyOp(state: State, rec: OpRecord): State & { result: unknown } {
  if (rec.kind === 'setRequestsKey') {
    const secrets = { ...state.secrets }
    if (rec.args[0]) secrets.requestsKey = rec.args[0]
    else delete secrets.requestsKey
    return { db: state.db, secrets, result: undefined }
  }
  const r = (OPS[rec.kind] as (db: Database, ...a: unknown[]) => { db: Database; result: unknown })(state.db, ...rec.args)
  return { db: r.db, secrets: state.secrets, result: r.result }
}

/** 기록한 변경을 다른 상태 위에 다시 적용. 더는 맞지 않는 변경(예: 그사이 지워진 학생)은 빼고 센다 */
function replay(state: State, list: OpRecord[]) {
  let cur = state
  const kept: OpRecord[] = []
  let dropped = 0
  for (const rec of list) {
    try {
      const r = applyOp(cur, rec)
      cur = { db: r.db, secrets: r.secrets }
      kept.push(rec)
    } catch {
      dropped++
    }
  }
  return { ...cur, kept, dropped }
}

// ───────── 저장 상태 (화면 상단 표시) ─────────

let saveState: SaveState = { phase: 'idle', unsaved: false, version: 0 }
const listeners = new Set<() => void>()
function setSaveState(patch: Partial<SaveState>) {
  saveState = { ...saveState, ...patch }
  for (const l of listeners) l()
}
const droppedNotice = (n: number) => ({ id: Date.now(), text: `다른 기기에서 바뀐 내용과 겹쳐서 수정 ${n}건은 저장하지 못했어요.` })

// ───────── 저장 엔진: 화면은 즉시, 업로드는 뒤에서 (SPEC 7.3) ─────────

/** 이 탭의 관리자 데이터: GitHub 에 있는 것(head·vault) + 아직 올리지 못한 변경(pending) = 화면(working) */
interface Engine {
  key: string
  githubToken: string | null
  meta: Meta
  head: Head | null
  vault: AdminVault
  working: Database
  /** 화면 기준 관리자 비밀 값 (working 과 같은 역할) */
  secrets: VaultSecrets
  pending: OpRecord[]
  checkedAt: number
}

/** 이어지는 수정은 이 시간(ms) 동안 모아서 한 커밋으로 */
const BATCH_MS = 2000
/** 다른 기기 저장을 확인하는 최소 간격 */
const RECHECK_MS = 30_000
const PENDING_KEY = 'gh:pending' // 아직 올리지 못한 변경 (관리자 키로 암호화, 이 기기에만)
const PENDING_AAD = 'pending-saves'

let engine: Engine | null = null
let loading: { key: string; p: Promise<Engine> } | null = null
let flushing = false
let flushTimer: ReturnType<typeof setTimeout> | undefined
/** 이 탭이 만든 커밋 — 공개 API 가 잠깐 옛 값을 줘도 그것으로 되돌아가지 않게 */
const ownCommits = new Set<string>()

interface PendingFile {
  baseSha: string | null
  ops: OpRecord[]
  db: Database
  secrets?: VaultSecrets
}

let persistChain: Promise<void> = Promise.resolve()
/** 대기 중인 변경을 기기에 암호화해서 보관 (앱을 닫았다 열어도 이어서 저장). 호출 순서대로 최신 상태를 쓴다 */
function persistPending(): Promise<void> {
  persistChain = persistChain.then(async () => {
    const eng = engine
    if (!eng) return
    try {
      if (!eng.pending.length) localStorage.removeItem(PENDING_KEY)
      else {
        const file: PendingFile = { baseSha: eng.head?.sha ?? null, ops: eng.pending, db: eng.working, secrets: eng.secrets }
        localStorage.setItem(PENDING_KEY, JSON.stringify(await encryptJson(eng.key, PENDING_AAD, file)))
      }
    } catch {
      // 저장 공간이 꽉 찼으면 메모리에만 (창을 닫기 전에 경고)
    }
  })
  return persistChain
}

async function readPending(key: string): Promise<PendingFile | null> {
  const raw = localStorage.getItem(PENDING_KEY)
  if (!raw) return null
  try {
    return await decryptJson<PendingFile>(key, PENDING_AAD, JSON.parse(raw) as EncFile)
  } catch {
    return null // 다른 관리자 키로 만든 것 — 그대로 둔다
  }
}

/** 관리자 데이터 준비 (로그인 직후·새로고침 후 한 번). 기기에 대기 중인 변경이 있으면 이어서 저장 */
function ensureEngine(key: string): Promise<Engine> {
  if (engine?.key === key) return Promise.resolve(engine)
  if (loading?.key === key) return loading.p
  const p = (async () => {
    const githubToken = await deviceToken(key)
    // 토큰이 만료됐어도 읽기는 되도록 공개 API 로 대신
    const sha = await headSha(githubToken).catch(() => latestSha())
    const { meta, vault } = await loadVault(key, sha)
    const eng: Engine = {
      key,
      githubToken,
      meta,
      head: sha ? { sha, tree: null } : null,
      vault,
      working: vault.db,
      secrets: vault.secrets ?? {},
      pending: [],
      checkedAt: Date.now(),
    }
    const saved = await readPending(key)
    if (saved?.ops.length) {
      if (sha && saved.baseSha === sha) {
        // 그사이 아무도 저장하지 않았음 → 화면에서 보던 그대로
        eng.working = migrate(saved.db) ?? vault.db
        eng.secrets = saved.secrets ?? eng.secrets
        eng.pending = saved.ops
      } else {
        const r = replay({ db: vault.db, secrets: eng.secrets }, saved.ops)
        eng.working = r.db
        eng.secrets = r.secrets
        eng.pending = r.kept
        if (r.dropped) setSaveState({ notice: droppedNotice(r.dropped) })
      }
    }
    if (engine?.key !== key) engine = eng
    cacheSettings(engine.working.settings)
    if (engine.pending.length) {
      setSaveState({ phase: 'saving', unsaved: true, version: saveState.version + 1 })
      scheduleFlush(0)
    }
    return engine
  })()
  loading = { key, p }
  p.finally(() => {
    if (loading?.p === p) loading = null
  }).catch(() => {})
  return p
}

function scheduleFlush(ms = BATCH_MS) {
  clearTimeout(flushTimer)
  flushTimer = setTimeout(() => void flush(), ms)
}

/** 다른 기기가 먼저 저장했을 때: 최신을 받아 대기 중인 변경을 다시 적용 */
async function rebase(eng: Engine, githubToken: string) {
  const sha = await headSha(githubToken)
  if (!sha) throw new OpError('STORAGE', '저장소에 저장하지 못했어요. 잠시 후 다시 시도해 주세요.')
  const { meta, vault } = await loadVault(eng.key, sha)
  const r = replay({ db: vault.db, secrets: vault.secrets ?? {} }, eng.pending)
  Object.assign(eng, { head: { sha, tree: null }, meta, vault, working: r.db, secrets: r.secrets, pending: r.kept })
  cacheSettings(r.db.settings)
  setSaveState({ version: saveState.version + 1, ...(r.dropped ? { notice: droppedNotice(r.dropped) } : {}) })
}

/** 모아 둔 변경을 한 커밋으로 올리기 (한 번에 하나씩) */
async function flush(): Promise<void> {
  const eng = engine
  if (!eng || flushing || !eng.pending.length) return
  clearTimeout(flushTimer)
  flushing = true
  setSaveState({ phase: 'saving', unsaved: true, message: undefined })
  const tm = new Timing('upload')
  try {
    const githubToken = eng.githubToken ?? (eng.githubToken = await deviceToken(eng.key))
    if (!githubToken) throw readOnly()
    for (let attempt = 1; ; attempt++) {
      const count = eng.pending.length
      const db = eng.working
      if (!eng.head) eng.head = { sha: (await headSha(githubToken))!, tree: null }
      const { vault, entries } = await encryptVault(eng.key, eng.meta, eng.vault, db, undefined, tm, eng.secrets)
      try {
        const head = await commitTree(githubToken, eng.head, entries, tm)
        ownCommits.add(head.sha)
        Object.assign(eng, { head, vault, pending: eng.pending.slice(count), checkedAt: Date.now() })
        break
      } catch (e) {
        if (!(e instanceof ConflictError)) throw e
        if (attempt >= MAX_ATTEMPTS) throw conflictError()
        await tm.step('충돌: 최신 데이터 다시 받기', () => rebase(eng, githubToken))
        if (!eng.pending.length) break
      }
    }
    tm.end()
    if (engine === eng) {
      await persistPending()
      setSaveState({ phase: eng.pending.length ? 'saving' : 'saved', unsaved: eng.pending.length > 0 })
    }
  } catch (e) {
    if (engine === eng)
      setSaveState({ phase: 'error', unsaved: true, message: e instanceof OpError ? e.message : '저장하지 못했어요. 다시 시도해 주세요.' })
  } finally {
    flushing = false
    if (engine === eng && eng.pending.length && saveState.phase !== 'error') scheduleFlush()
  }
}

if (typeof window !== 'undefined')
  window.addEventListener('online', () => {
    if (saveState.phase === 'error') void flush()
  })

const sync: SaveSync = {
  subscribe(l) {
    listeners.add(l)
    return () => listeners.delete(l)
  },
  get: () => saveState,
  retry: () => void flush(),
}

/** 변경 1건: 이 기기의 데이터에 바로 적용하고 결과를 돌려준 뒤, 업로드는 큐에 (SPEC 7.3) */
async function enqueue<K extends keyof Ops | 'setRequestsKey'>(
  token: string,
  kind: K,
  ...args: K extends keyof Ops ? OpArgs<K> : SecretRecord['args']
): Promise<K extends keyof Ops ? ReturnType<Ops[K]>['result'] : void> {
  const { key } = adminSession(token)
  const eng = await ensureEngine(key)
  eng.githubToken = await deviceToken(key)
  if (!eng.githubToken) throw readOnly()
  const rec = { kind, args } as OpRecord
  const { db, secrets, result } = applyOp({ db: eng.working, secrets: eng.secrets }, rec) // 검증 오류(OpError)는 여기서 바로
  eng.working = db
  eng.secrets = secrets
  eng.pending.push(rec)
  cacheSettings(db.settings)
  setSaveState({ phase: 'saving', unsaved: true, message: undefined })
  await persistPending()
  if (!flushing) scheduleFlush()
  return result as K extends keyof Ops ? ReturnType<Ops[K]>['result'] : void
}

/** 다른 기기에서 저장한 것이 있으면 받기 (대기 중인 변경이 없을 때만) */
async function refreshFromRemote(eng: Engine) {
  eng.checkedAt = Date.now()
  let sha: string | null
  try {
    sha = await headSha(eng.githubToken ?? (eng.githubToken = await deviceToken(eng.key)))
  } catch {
    return // 오프라인 등 — 이 기기 데이터로 계속
  }
  if (!sha || sha === eng.head?.sha || ownCommits.has(sha) || eng.pending.length || flushing) return
  const { meta, vault } = await loadVault(eng.key, sha)
  if (engine !== eng || eng.pending.length || flushing) return
  Object.assign(eng, { head: { sha, tree: null }, meta, vault, working: vault.db, secrets: vault.secrets ?? {} })
  cacheSettings(vault.db.settings)
}

/** 처음 설정·가져오기처럼 통째로 바꾼 뒤: 대기 중이던 변경은 버리고 새 상태로 */
function resetEngine(eng: Omit<Engine, 'pending' | 'checkedAt' | 'secrets'>) {
  clearTimeout(flushTimer)
  engine = { ...eng, secrets: eng.vault.secrets ?? {}, pending: [], checkedAt: Date.now() }
  if (eng.head) ownCommits.add(eng.head.sha)
  localStorage.removeItem(PENDING_KEY)
  cacheSettings(eng.working.settings)
  setSaveState({ phase: 'idle', unsaved: false, message: undefined, version: saveState.version + 1 })
}

/** 변환기 결과 JSON 7개 → Database (v2 해시 비밀번호는 연락처 뒤 4자리로, 옛 songs.json 은 자료실로) */
export function parseImport(files: ImportFiles): Database {
  const need = ['students', 'groups', 'sessions', 'lessonLogs', 'credits', 'settings'] as const
  const missing: string[] = need.filter((k) => files[k] === undefined)
  if (files.materials === undefined && files.songs === undefined) missing.push('materials')
  if (missing.length) throw new OpError('IMPORT_MISSING', `가져올 파일이 빠졌어요: ${missing.map((m) => m + '.json').join(', ')}`)
  const raw = { ...files, settings: { schemaVersion: 1, ...(files.settings as object) } } as unknown as Database
  const db = migrate(raw)
  if (!db) throw new OpError('SCHEMA', '앱보다 새로운 형식의 파일이에요.')
  db.settings = normalizeSettings(db.settings)
  return db
}

function randomPin(len = 4): string {
  return Array.from(crypto.getRandomValues(new Uint32Array(len)), (n) => String(n % 10)).join('')
}

const nowIso = () => new Date().toISOString()

// ───────── 어댑터 ─────────

const github: GitHubFeatures = {
  async isSetUp() {
    return (await readMeta(await latestSha())) !== null
  },

  async setup({ adminId, password, githubToken: rawToken, files }, onProgress) {
    const githubToken = cleanGithubToken(rawToken)
    if (!adminId.trim()) throw new OpError('NO_ADMIN_ID', '관리자 아이디를 입력해 주세요.')
    if (password.length < MIN_ADMIN_PASSWORD) throw new OpError('SHORT_PASSWORD', `관리자 비밀번호는 ${MIN_ADMIN_PASSWORD}자 이상이어야 해요.`)
    if (await github.isSetUp()) throw new OpError('ALREADY', '이미 설정된 저장소예요. 관리자로 로그인한 뒤 설정 → 데이터 가져오기를 써 주세요.')
    await checkToken(githubToken)
    const db = parseImport(files)
    const meta = await newMeta(adminId, DEFAULT_ITERATIONS)
    const key = await deriveAdminKey(password, meta)
    const { vault, entries } = await encryptVault(key, meta, null, db, onProgress)
    const base = await headSha(githubToken)
    const head = await commitTree(githubToken, { sha: base!, tree: null }, [fileEntry(META_PATH, meta), ...entries]).catch((e) => {
      throw e instanceof ConflictError ? new OpError('CONFLICT', '다른 곳에서 동시에 저장하고 있어요. 다시 시도해 주세요.') : e
    })
    localStorage.setItem(DEVICE_TOKEN_KEY, JSON.stringify(await encryptJson(key, DEVICE_TOKEN_AAD, githubToken)))
    resetEngine({ key, githubToken, meta, head, vault, working: db })
    return { students: Object.keys(vault.access).length }
  },

  async importData(token, files, onProgress) {
    const { key } = adminSession(token)
    const githubToken = await deviceToken(key)
    if (!githubToken) throw readOnly()
    const db = parseImport(files)
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      const sha = await headSha(githubToken)
      const { meta, vault: prev } = await loadVault(key, sha)
      // 전체를 바꿔 넣는다: 새 파일을 만들고 이전 학생 파일은 모두 지움
      const { vault, entries } = await encryptVault(key, meta, null, db, onProgress, undefined, prev.secrets ?? {}) // 신청곡 키 등은 유지
      const keep = new Set(entries.map((e) => e.path))
      for (const a of Object.values(prev.access)) if (!keep.has(studentPath(a.fileId))) entries.push(removeEntry(studentPath(a.fileId)))
      try {
        const head = await commitTree(githubToken, { sha: sha!, tree: null }, entries)
        resetEngine({ key, githubToken, meta, head, vault, working: db })
        return { students: Object.keys(vault.access).length }
      } catch (e) {
        if (!(e instanceof ConflictError)) throw e
      }
    }
    throw conflictError()
  },

  async canWrite(token) {
    return !!(await deviceToken(adminSession(token).key))
  },

  async registerDeviceToken(token, rawToken) {
    const githubToken = cleanGithubToken(rawToken)
    const { key } = adminSession(token)
    await checkToken(githubToken)
    localStorage.setItem(DEVICE_TOKEN_KEY, JSON.stringify(await encryptJson(key, DEVICE_TOKEN_AAD, githubToken)))
    if (engine?.key === key) engine.githubToken = githubToken
    if (saveState.phase === 'error') void flush()
  },

  forgetDeviceToken() {
    localStorage.removeItem(DEVICE_TOKEN_KEY)
    if (engine) engine.githubToken = null
  },

  async kdfIterations() {
    return (await readMeta(await latestSha()))?.kdf.iterations ?? DEFAULT_ITERATIONS
  },
}

/** 토큰으로 데이터 저장소에 쓸 수 있는지 (저장소 정보의 permissions.push) */
async function checkToken(githubToken: string) {
  const repo = await gh<{ permissions?: { push?: boolean } }>(cleanGithubToken(githubToken), '')
  if (repo.permissions && repo.permissions.push === false)
    throw new OpError('TOKEN', `이 토큰으로는 ${REPO} 에 저장할 수 없어요. Contents 쓰기 권한을 확인해 주세요.`)
}

export class GitHubAdapter implements DataAdapter {
  github = github

  async login(loginId: string, password: string): Promise<AuthSession> {
    const sha = await latestSha()
    let meta: Meta | null
    try {
      meta = await readMeta(sha)
    } catch (e) {
      throw new LoginError('NETWORK', e instanceof OpError ? e.message : connectionMessage(navigator.onLine))
    }
    if (!meta) throw new LoginError('NOT_SET_UP', '아직 처음 설정을 하지 않았어요. 선생님이 "처음 설정하기"를 먼저 해 주세요.')
    const invalid = () => new LoginError('INVALID_CREDENTIALS', '아이디 또는 비밀번호가 맞지 않아요')
    const now = Date.now()

    if ((await adminIdHash(loginId, meta.salt)) === meta.adminIdHash) {
      const key = await deriveAdminKey(password, meta)
      try {
        await ensureEngine(key)
      } catch (e) {
        if (e instanceof DecryptError) throw invalid()
        throw new LoginError('NETWORK', e instanceof OpError ? e.message : '데이터를 불러오지 못했어요.')
      }
      const s: Session = { role: 'admin', key, exp: now + ADMIN_TTL }
      return { token: encodeSession(s), role: 'admin', profile: { role: 'admin', id: 'admin', name: '선생님' }, expiresAt: s.exp }
    }

    // 학생: 아이디+비밀번호 → 파일 이름·키. 파일이 없거나 해독되지 않으면 = 맞지 않음
    const access = await deriveStudentAccess(loginId, password, meta)
    const path = studentPath(access.fileId)
    const file = await readEnc(path, sha).catch(() => null)
    if (!file) throw invalid()
    let bundle: StudentBootstrap
    try {
      bundle = await decryptJson<StudentBootstrap>(access.key, path, file)
    } catch {
      throw invalid()
    }
    cacheSettings(bundle.settings)
    const name = loginId.trim()
    const s: Session = { role: 'student', key: access.key, fileId: access.fileId, studentId: bundle.student.id, name, exp: now + STUDENT_TTL }
    return { token: encodeSession(s), role: 'student', profile: { role: 'student', id: bundle.student.id, name }, expiresAt: s.exp }
  }

  async me(token: string): Promise<Profile | null> {
    const s = decodeSession(token)
    if (!s) return null
    return s.role === 'admin' ? { role: 'admin', id: 'admin', name: '선생님' } : { role: 'student', id: s.studentId, name: s.name }
  }

  async getSettings(): Promise<Settings> {
    try {
      return normalizeSettings(JSON.parse(localStorage.getItem(SETTINGS_CACHE_KEY) ?? '{}'))
    } catch {
      return DEFAULT_SETTINGS
    }
  }

  async getStudentBootstrap(token: string): Promise<StudentBootstrap> {
    const s = decodeSession(token)
    if (!s || s.role !== 'student') throw new AuthError('다시 로그인해 주세요.')
    const path = studentPath(s.fileId)
    const file = await readEnc(path, await latestSha())
    // 파일이 없어짐 = 비밀번호가 바뀌었거나 수강 종료 → 다시 로그인
    if (!file) throw new AuthError('다시 로그인해 주세요.')
    try {
      const b = await decryptJson<StudentBootstrap>(s.key, path, file)
      b.settings = normalizeSettings(b.settings)
      cacheSettings(b.settings)
      return b
    } catch {
      throw new AuthError('다시 로그인해 주세요.')
    }
  }

  async getAdminData(token: string): Promise<Database> {
    const { key } = adminSession(token)
    try {
      const eng = await ensureEngine(key)
      // 화면은 이 기기 데이터 기준. 대기 중인 변경이 없고 한동안 확인하지 않았으면 다른 기기 저장만 확인
      if (!eng.pending.length && !flushing && Date.now() - eng.checkedAt > RECHECK_MS) await refreshFromRemote(eng)
      return structuredClone(eng.working)
    } catch (e) {
      if (e instanceof DecryptError) throw new AuthError('다시 로그인해 주세요.')
      throw e
    }
  }

  exportData = (token: string) => this.getAdminData(token)

  createSessions = (t: string, draft: SessionDraft) => enqueue(t, 'createSessions', draft)
  updateSession = (t: string, id: string, scope: ops.Scope, patch: ops.SessionPatch) => enqueue(t, 'updateSession', id, scope, patch)
  deleteSession = (t: string, id: string, scope: ops.Scope) => enqueue(t, 'deleteSession', id, scope)
  batchSessions = (t: string, ids: string[], op: ops.BatchOp) => enqueue(t, 'batchSessions', ids, op)
  saveAttendance = (t: string, sessionId: string, entries: ops.AttendanceEntry[]) => enqueue(t, 'saveAttendance', sessionId, entries, nowIso())

  createStudent = (t: string, input: ops.StudentInput) =>
    enqueue(t, 'createStudent', input, ops.pinFromPhones(input.phone, input.guardianPhone) ?? randomPin(), nowIso())
  updateStudent = (t: string, id: string, input: ops.StudentInput) => enqueue(t, 'updateStudent', id, input, nowIso())
  deleteStudent = (t: string, id: string) => enqueue(t, 'deleteStudent', id)
  resetPin = async (t: string, id: string, mode: 'phone' | 'random') => {
    const db = await this.getAdminData(t)
    const s = db.students.find((x) => x.id === id)
    if (!s) throw new OpError('NOT_FOUND', '학생을 찾을 수 없어요.')
    const pin = mode === 'phone' ? ops.pinFromPhones(s.phone, s.guardianPhone) : randomPin()
    if (!pin) throw new OpError('NO_PHONE', '연락처가 없어서 뒤 4자리로 만들 수 없어요. 임의 번호로 만들어 주세요.')
    return enqueue(t, 'setStudentPin', id, pin, nowIso())
  }

  createGroup = (t: string, input: ops.GroupInput) => enqueue(t, 'createGroup', input)
  updateGroup = (t: string, id: string, input: ops.GroupInput, applyToFuture: boolean) => enqueue(t, 'updateGroup', id, input, applyToFuture, todaySeoul())
  setGroupStatus = (t: string, id: string, status: GroupStatus) => enqueue(t, 'setGroupStatus', id, status)
  deleteGroup = (t: string, id: string) => enqueue(t, 'deleteGroup', id)

  addCredit = (t: string, input: Omit<Credit, 'id'>) => enqueue(t, 'addCredit', input)
  deleteCredit = (t: string, id: string) => enqueue(t, 'deleteCredit', id)
  saveLog = (t: string, id: string | null, input: ops.LogInput) => enqueue(t, 'saveLog', id, input, nowIso())
  deleteLog = (t: string, id: string) => enqueue(t, 'deleteLog', id)
  saveMaterial = (t: string, id: string | null, input: ops.MaterialInput) => enqueue(t, 'saveMaterial', id, input, nowIso())
  deleteMaterial = (t: string, id: string) => enqueue(t, 'deleteMaterial', id)
  updateSettings = (t: string, patch: Partial<Settings>) => enqueue(t, 'updateSettings', patch)

  async getRequestsKey(t: string) {
    return (await ensureEngine(adminSession(t).key)).secrets.requestsKey ?? null
  }
  setRequestsKey = (t: string, key: string | null) => enqueue(t, 'setRequestsKey', cleanRequestsKey(key))

  sync = sync
}


export const createAdapter = (): DataAdapter => new GitHubAdapter()
