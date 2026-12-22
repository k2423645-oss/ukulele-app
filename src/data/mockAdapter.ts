// 로컬 프로토타입용 어댑터 (VITE_DATA_MODE=mock).
// seed/*.json 으로 시작하고, 변경은 브라우저 localStorage 에 저장한다 (새로고침해도 유지).
// ⚠️ 여기의 검증은 흉내일 뿐 보안이 아니다. 운영(GitHub 전용 모드)에서는 암호화 키로 권한이 나뉜다 (SPEC 3장).
import { sameLoginId } from '../domain/auth'
import { todaySeoul } from '../domain/date'
import { OpError } from '../domain/errors'
import * as ops from '../domain/ops'
import { cleanRequestsKey } from '../domain/requests'
import { buildStudentBootstrap } from '../domain/permissions'
import type { Database, Group, GroupStatus, Profile, Settings, Student, StudentBootstrap } from '../domain/types'
import { AuthError, LoginError, type AuthSession, type DataAdapter } from './adapter'
import { migrate } from './migrate'
import { seedDatabase } from './seed'

// 프로토타입 전용 관리자 계정. 운영에서는 처음 설정 때 정한 관리자 ID·비밀번호(8자 이상)를 쓴다.
const MOCK_ADMIN_ID = 'admin'
const MOCK_ADMIN_PASSWORD = '1234'

const STUDENT_TTL = 30 * 24 * 60 * 60 * 1000 // DECISION: D7 — 학생 로그인 유지 30일
const ADMIN_TTL = 12 * 60 * 60 * 1000
const DB_KEY = 'mock:db'
const REQUESTS_KEY = 'mock:requestsKey'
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

// ───────── 가짜 토큰: base64(JSON), 서명 없음 — 목업 전용 ─────────

type TokenPayload = { sub: string; role: string; exp: number; name?: string }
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

/** 운영과 같이 인사말 이름 = 로그인할 때 입력한 아이디 (학생 파일에는 이름이 없음) */
function studentProfile(s: Student, typedId: string): Profile {
  return { role: 'student', id: s.id, name: typedId.trim() || s.loginId }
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
    const now = Date.now()
    // 로그인 시도 제한 없음 (서버가 없는 운영 방식과 같게, SPEC 3.1)
    const invalid = () => new LoginError('INVALID_CREDENTIALS', '아이디 또는 비밀번호가 맞지 않아요')

    if (sameLoginId(loginId, MOCK_ADMIN_ID)) {
      if (password !== MOCK_ADMIN_PASSWORD) throw invalid()
      return { token: makeToken({ sub: 'admin', role: 'admin', exp: now + ADMIN_TTL }), role: 'admin', profile: adminProfile, expiresAt: now + ADMIN_TTL }
    }

    // 운영에서는 종료 학생의 파일이 없어 "맞지 않아요"와 같게 보인다
    const student = db.students.find((s) => sameLoginId(s.loginId, loginId))
    if (!student || !student.pin || student.pin !== password.trim() || student.status === 'ended') throw invalid()
    const exp = now + STUDENT_TTL
    const name = loginId.trim()
    return { token: makeToken({ sub: student.id, role: 'student', exp, name }), role: 'student', profile: studentProfile(student, name), expiresAt: exp }
  }

  async me(token: string): Promise<Profile | null> {
    const p = readToken(token)
    if (!p || p.exp < Date.now()) return null
    if (p.role === 'admin') return adminProfile
    const s = db.students.find((x) => x.id === p.sub)
    if (!s || s.status === 'ended') return null
    return studentProfile(s, p.name ?? '')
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
    let student!: Student
    await write(token, (d) => {
      const r = ops.createStudent(d, input, pin, nowIso())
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
    await write(token, (d) => ops.setStudentPin(d, id, pin, nowIso()))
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

  async saveMaterial(token: string, id: string | null, input: ops.MaterialInput) {
    let newId = id ?? ''
    await write(token, (d) => {
      const r = ops.saveMaterial(d, id, input, nowIso())
      newId = r.id
      return r.db
    })
    return newId
  }

  async deleteMaterial(token: string, id: string) {
    await write(token, (d) => ops.deleteMaterial(d, id))
  }

  async updateSettings(token: string, patch: Partial<Settings>) {
    await write(token, (d) => ops.updateSettings(d, patch))
  }

  // 신청곡 관리자 키: 목업은 이 브라우저에만 (운영은 admin.enc 안에 암호화)
  async getRequestsKey(token: string) {
    requireAdmin(token)
    return localStorage.getItem(REQUESTS_KEY)
  }

  async setRequestsKey(token: string, key: string | null) {
    await delay()
    requireAdmin(token)
    const k = cleanRequestsKey(key)
    if (k) localStorage.setItem(REQUESTS_KEY, k)
    else localStorage.removeItem(REQUESTS_KEY)
  }

  async resetSampleData(token: string) {
    await write(token, () => seedDatabase())
  }
}

export const createAdapter = (): DataAdapter => new MockAdapter()
