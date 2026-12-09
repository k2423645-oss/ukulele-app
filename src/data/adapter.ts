import type { Profile, Role, Settings, StudentBootstrap } from '../domain/types'

/** 로그인 세션 (운영에서는 JWT, 목업에서는 가짜 토큰) */
export interface AuthSession {
  token: string
  role: Role
  profile: Profile
  expiresAt: number // epoch ms
}

export type LoginErrorCode = 'INVALID_CREDENTIALS' | 'LOCKED' | 'ENDED' | 'NO_PIN' | 'NETWORK'

export class LoginError extends Error {
  constructor(
    public code: LoginErrorCode,
    message: string,
    public attempt?: number, // 몇 번째 실패인지 (n/5)
  ) {
    super(message)
  }
}

/**
 * 데이터 접근 인터페이스 (SPEC 2.3).
 * 구현체: MockAdapter(로컬, seed/*.json) · WorkerAdapter(운영, 다음 단계)
 * 화면은 이 인터페이스만 사용한다. 기능이 늘 때마다 메서드를 추가한다.
 */
export interface DataAdapter {
  /** POST /api/login */
  login(loginId: string, password: string): Promise<AuthSession>
  /** GET /api/me — 토큰이 유효하지 않으면 null */
  me(token: string): Promise<Profile | null>
  /** GET /api/settings */
  getSettings(): Promise<Settings>
  /** GET /api/bootstrap (학생 토큰) — 본인 데이터만. 토큰이 유효하지 않으면 AuthError */
  getStudentBootstrap(token: string): Promise<StudentBootstrap>
}

/** 401 — 로그인 화면으로 보내야 하는 오류 */
export class AuthError extends Error {}
