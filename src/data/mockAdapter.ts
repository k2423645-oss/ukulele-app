// 로컬 프로토타입용 어댑터 (VITE_DATA_MODE=mock). seed/*.json 만 사용하고 서버와 통신하지 않는다.
// ⚠️ 여기의 검증은 흉내일 뿐 보안이 아니다. 실제 인증·권한 필터링은 Worker에서 한다 (SPEC 3.3).
import { sameLoginId, verifyPin } from '../domain/auth'
import { emptyFailState, isLocked, MAX_FAILURES, recordFailure, type FailState } from '../domain/loginLimit'
import { buildStudentBootstrap, toStudentView } from '../domain/permissions'
import type { Profile, Settings, Student, StudentBootstrap } from '../domain/types'
import { AuthError, LoginError, type AuthSession, type DataAdapter } from './adapter'
import { seedDatabase } from './seed'

// 프로토타입 전용 관리자 계정. 운영(Worker)에서는 Secret ADMIN_ID / ADMIN_PASSWORD_HASH 를 쓴다.
const MOCK_ADMIN_ID = 'admin'
const MOCK_ADMIN_PASSWORD = '1234'

const STUDENT_TTL = 30 * 24 * 60 * 60 * 1000 // DECISION: D7 — 학생 로그인 유지 30일
const ADMIN_TTL = 12 * 60 * 60 * 1000
const FAIL_KEY = 'mock:loginFail:'
const LATENCY_MS = 250

const db = seedDatabase()
const students = db.students

const delay = () => new Promise((r) => setTimeout(r, LATENCY_MS))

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

/** 가짜 토큰: base64(JSON). 서명 없음 — 목업 전용 */
function makeToken(payload: { sub: string; role: string; exp: number }) {
  return 'mock.' + btoa(unescape(encodeURIComponent(JSON.stringify(payload))))
}
function readToken(token: string): { sub: string; role: string; exp: number } | null {
  if (!token.startsWith('mock.')) return null
  try {
    return JSON.parse(decodeURIComponent(escape(atob(token.slice(5)))))
  } catch {
    return null
  }
}

function studentProfile(s: Student): Profile {
  return { role: 'student', id: s.id, name: s.name, student: toStudentView(s) }
}
const adminProfile: Profile = { role: 'admin', id: 'admin', name: '선생님' }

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

    const student = students.find((s) => sameLoginId(s.loginId, loginId))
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
    const s = students.find((x) => x.id === p.sub)
    if (!s || s.status === 'ended') return null
    return studentProfile(s)
  }

  async getSettings(): Promise<Settings> {
    return db.settings
  }

  async getStudentBootstrap(token: string): Promise<StudentBootstrap> {
    await delay()
    const p = readToken(token)
    if (!p || p.exp < Date.now() || p.role !== 'student') throw new AuthError('로그인이 필요해요')
    const b = buildStudentBootstrap(db, p.sub)
    if (!b || b.student.status === 'ended') throw new AuthError('로그인이 필요해요')
    // 실제 네트워크 응답처럼 JSON 왕복 (참조 공유 방지)
    return JSON.parse(JSON.stringify(b)) as StudentBootstrap
  }
}
