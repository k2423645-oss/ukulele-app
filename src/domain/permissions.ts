import type { Role, Student, StudentView } from './types'

/** 학생 토큰 응답에서 숨길 필드 제거 (SPEC 3.3). Worker가 응답 직전에 호출한다. */
export function toStudentView(s: Student): StudentView {
  const { memo: _m, phone: _p, guardianPhone: _g, pin: _pin, ...rest } = s
  return rest
}

/** 역할별 첫 화면 경로 */
export function homePathFor(role: Role): string {
  return role === 'admin' ? '/admin' : '/student'
}

/** 경로 접근 허용 여부 — 프론트 라우팅용. 실제 데이터 권한은 Worker에서 강제한다. */
export function canAccessPath(role: Role, path: string): boolean {
  if (path.startsWith('/admin')) return role === 'admin'
  if (path.startsWith('/student')) return role === 'student'
  return true
}
