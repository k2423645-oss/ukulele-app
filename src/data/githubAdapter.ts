// 운영 어댑터 — GitHub 전용 모드 (SPEC 2·3·7장)
// 데이터 저장소(공개)에는 암호화 파일만: meta.json(평문, 개인정보 없음) · admin.enc · students/<fileId>.enc
// - 학생: 토큰 없이 자기 파일 하나만 내려받아 해독
// - 관리자: admin.enc 해독. 저장은 이 기기에 등록한 GitHub 토큰으로, 바뀐 파일만 한 커밋(메시지 "update data")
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
import { DEFAULT_SETTINGS, normalizeSettings } from '../domain/settings'
import type { Database, Profile, Settings, StudentBootstrap } from '../domain/types'
import { planStudentFiles, syncAccess, type AdminVault } from '../domain/vault'
import { AuthError, LoginError, type AuthSession, type DataAdapter, type GitHubFeatures, type ImportFiles } from './adapter'
import { migrate } from './migrate'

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
  return { meta, vault: { db, access: raw.access ?? {} } }
}

// ───────── GitHub 쓰기 (토큰 필요) ─────────

class ConflictError extends Error {}

async function gh<T>(githubToken: string, path: string, init: RequestInit = {}): Promise<T> {
  let res: Response
  try {
    res = await fetch(`${API}/repos/${REPO}${path}`, {
      ...init,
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

/** 파일들을 한 커밋으로 (sha: null = 삭제). 그사이 브랜치가 움직였으면 ConflictError */
async function commitFiles(githubToken: string, files: TreeEntry[]): Promise<string> {
  const ref = await gh<{ object: { sha: string } }>(githubToken, `/git/ref/heads/${BRANCH}`)
  const base = await gh<{ tree: { sha: string } }>(githubToken, `/git/commits/${ref.object.sha}`)
  const tree = await gh<{ sha: string }>(githubToken, '/git/trees', { method: 'POST', body: JSON.stringify({ base_tree: base.tree.sha, tree: files }) })
  const commit = await gh<{ sha: string }>(githubToken, '/git/commits', {
    method: 'POST',
    body: JSON.stringify({ message: COMMIT_MESSAGE, tree: tree.sha, parents: [ref.object.sha] }),
  })
  await gh(githubToken, `/git/refs/heads/${BRANCH}`, { method: 'PATCH', body: JSON.stringify({ sha: commit.sha, force: false }) })
  return commit.sha
}

const fileEntry = (path: string, data: unknown): TreeEntry => ({ path, mode: '100644', type: 'blob', content: JSON.stringify(data) + '\n' })
const removeEntry = (path: string): TreeEntry => ({ path, mode: '100644', type: 'blob', sha: null })

/** admin.enc + 바뀐 학생 파일만 암호화해서 트리 항목으로 */
async function encryptVault(adminKey: string, meta: Meta, prev: AdminVault | null, db: Database, onProgress?: (d: number, t: number) => void) {
  const vault: AdminVault = { db, access: await syncAccess(db, prev?.access ?? {}, meta, onProgress) }
  const plan = planStudentFiles(prev, vault)
  const entries: TreeEntry[] = [fileEntry(ADMIN_PATH, await encryptJson(adminKey, ADMIN_PATH, vault))]
  for (const w of plan.write) entries.push(fileEntry(w.path, await encryptJson(w.key, w.path, w.bundle)))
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

let vaultCache: { sha: string; meta: Meta; vault: AdminVault } | null = null

/**
 * 변경 1건 = 커밋 1개. fn 은 최신 DB 에 변경을 적용하는 순수 함수 (충돌 시 다시 호출, SPEC 7.3)
 */
async function mutate<T>(token: string, fn: (db: Database) => { db: Database; result: T }): Promise<T> {
  const { key } = adminSession(token)
  const githubToken = await deviceToken(key)
  if (!githubToken) throw readOnly()
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const sha = await latestSha(githubToken)
    const cur = sha && vaultCache?.sha === sha ? vaultCache : { sha, ...(await loadVault(key, sha)) }
    const { db, result } = fn(structuredClone(cur.vault.db))
    const { vault, entries } = await encryptVault(key, cur.meta, cur.vault, db)
    try {
      const newSha = await commitFiles(githubToken, entries)
      vaultCache = { sha: newSha, meta: cur.meta, vault }
      cacheSettings(vault.db.settings)
      return result
    } catch (e) {
      if (!(e instanceof ConflictError)) throw e
      vaultCache = null
    }
  }
  throw new OpError('CONFLICT', '다른 곳에서 동시에 저장하고 있어요. 잠시 후 다시 시도해 주세요.')
}

/** 변환기 결과 JSON 7개 → Database (v2 해시 비밀번호는 연락처 뒤 4자리로) */
export function parseImport(files: ImportFiles): Database {
  const need = ['students', 'groups', 'sessions', 'lessonLogs', 'credits', 'songs', 'settings'] as const
  const missing = need.filter((k) => files[k] === undefined)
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
    const sha = await commitFiles(githubToken, [fileEntry(META_PATH, meta), ...entries]).catch((e) => {
      throw e instanceof ConflictError ? new OpError('CONFLICT', '다른 곳에서 동시에 저장하고 있어요. 다시 시도해 주세요.') : e
    })
    vaultCache = { sha, meta, vault }
    localStorage.setItem(DEVICE_TOKEN_KEY, JSON.stringify(await encryptJson(key, DEVICE_TOKEN_AAD, githubToken)))
    cacheSettings(db.settings)
    return { students: Object.keys(vault.access).length }
  },

  async importData(token, files, onProgress) {
    const { key } = adminSession(token)
    const githubToken = await deviceToken(key)
    if (!githubToken) throw readOnly()
    const db = parseImport(files)
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      const sha = await latestSha(githubToken)
      const { meta, vault: prev } = await loadVault(key, sha)
      // 전체를 바꿔 넣는다: 새 파일을 만들고 이전 학생 파일은 모두 지움
      const { vault, entries } = await encryptVault(key, meta, null, db, onProgress)
      const keep = new Set(entries.map((e) => e.path))
      for (const a of Object.values(prev.access)) if (!keep.has(studentPath(a.fileId))) entries.push(removeEntry(studentPath(a.fileId)))
      try {
        vaultCache = { sha: await commitFiles(githubToken, entries), meta, vault }
        cacheSettings(db.settings)
        return { students: Object.keys(vault.access).length }
      } catch (e) {
        if (!(e instanceof ConflictError)) throw e
      }
    }
    throw new OpError('CONFLICT', '다른 곳에서 동시에 저장하고 있어요. 잠시 후 다시 시도해 주세요.')
  },

  async canWrite(token) {
    return !!(await deviceToken(adminSession(token).key))
  },

  async registerDeviceToken(token, rawToken) {
    const githubToken = cleanGithubToken(rawToken)
    const { key } = adminSession(token)
    await checkToken(githubToken)
    localStorage.setItem(DEVICE_TOKEN_KEY, JSON.stringify(await encryptJson(key, DEVICE_TOKEN_AAD, githubToken)))
  },

  forgetDeviceToken() {
    localStorage.removeItem(DEVICE_TOKEN_KEY)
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
        const { vault } = await loadVault(key, sha)
        vaultCache = sha ? { sha, meta, vault } : null
        cacheSettings(vault.db.settings)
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
    const sha = await latestSha()
    if (sha && vaultCache?.sha === sha) return structuredClone(vaultCache.vault.db)
    try {
      const { meta, vault } = await loadVault(key, sha)
      if (sha) vaultCache = { sha, meta, vault }
      cacheSettings(vault.db.settings)
      return structuredClone(vault.db)
    } catch (e) {
      if (e instanceof DecryptError) throw new AuthError('다시 로그인해 주세요.')
      throw e
    }
  }

  exportData = (token: string) => this.getAdminData(token)

  createSessions = (t: string, draft: Parameters<typeof ops.createSessions>[1]) =>
    mutate(t, (db) => {
      const r = ops.createSessions(db, draft)
      return { db: r.db, result: r.created }
    })
  updateSession = (t: string, id: string, scope: ops.Scope, patch: ops.SessionPatch) =>
    mutate(t, (db) => ({ db: ops.updateSessions(db, id, scope, patch), result: undefined }))
  deleteSession = (t: string, id: string, scope: ops.Scope) => mutate(t, (db) => ({ db: ops.deleteSessions(db, id, scope), result: undefined }))
  batchSessions = (t: string, ids: string[], op: ops.BatchOp) => mutate(t, (db) => ({ db: ops.batchSessions(db, ids, op), result: undefined }))
  saveAttendance = (t: string, sessionId: string, entries: ops.AttendanceEntry[]) =>
    mutate(t, (db) => ({ db: entries.length ? ops.applyAttendance(db, sessionId, entries, nowIso()) : ops.resetAttendance(db, sessionId), result: undefined }))

  createStudent = (t: string, input: ops.StudentInput) => {
    const pin = ops.pinFromPhones(input.phone, input.guardianPhone) ?? randomPin()
    return mutate(t, (db) => {
      const r = ops.createStudent(db, input, pin, nowIso())
      return { db: r.db, result: { student: r.student, pin } }
    })
  }
  updateStudent = (t: string, id: string, input: ops.StudentInput) => mutate(t, (db) => ({ db: ops.updateStudent(db, id, input, nowIso()), result: undefined }))
  deleteStudent = (t: string, id: string) => mutate(t, (db) => ({ db: ops.deleteStudent(db, id), result: undefined }))
  resetPin = (t: string, id: string, mode: 'phone' | 'random') =>
    mutate(t, (db) => {
      const s = db.students.find((x) => x.id === id)
      if (!s) throw new OpError('NOT_FOUND', '학생을 찾을 수 없어요.')
      const pin = mode === 'phone' ? ops.pinFromPhones(s.phone, s.guardianPhone) : randomPin()
      if (!pin) throw new OpError('NO_PHONE', '연락처가 없어서 뒤 4자리로 만들 수 없어요. 임의 번호로 만들어 주세요.')
      return { db: ops.setStudentPin(db, id, pin, nowIso()), result: { pin } }
    })

  createGroup = (t: string, input: ops.GroupInput) =>
    mutate(t, (db) => {
      const r = ops.createGroup(db, input)
      return { db: r.db, result: r.group }
    })
  updateGroup = (t: string, id: string, input: ops.GroupInput, applyToFuture: boolean) =>
    mutate(t, (db) => ({ db: ops.updateGroup(db, id, input, applyToFuture, todaySeoul()), result: undefined }))
  setGroupStatus = (t: string, id: string, status: 'active' | 'inactive') => mutate(t, (db) => ({ db: ops.setGroupStatus(db, id, status), result: undefined }))
  deleteGroup = (t: string, id: string) => mutate(t, (db) => ({ db: ops.deleteGroup(db, id), result: undefined }))

  addCredit = (t: string, input: Parameters<typeof ops.addCredit>[1]) => mutate(t, (db) => ({ db: ops.addCredit(db, input), result: undefined }))
  deleteCredit = (t: string, id: string) => mutate(t, (db) => ({ db: ops.deleteCredit(db, id), result: undefined }))
  saveLog = (t: string, id: string | null, input: ops.LogInput) => mutate(t, (db) => ({ db: ops.saveLog(db, id, input, nowIso()), result: undefined }))
  deleteLog = (t: string, id: string) => mutate(t, (db) => ({ db: ops.deleteLog(db, id), result: undefined }))
  saveSong = (t: string, id: string | null, input: ops.SongInput) =>
    mutate(t, (db) => {
      const r = ops.saveSong(db, id, input, nowIso())
      return { db: r.db, result: r.id }
    })
  deleteSong = (t: string, id: string) => mutate(t, (db) => ({ db: ops.deleteSong(db, id), result: undefined }))
  updateSettings = (t: string, patch: Partial<Settings>) => mutate(t, (db) => ({ db: ops.updateSettings(db, patch), result: undefined }))
}


export const createAdapter = (): DataAdapter => new GitHubAdapter()
