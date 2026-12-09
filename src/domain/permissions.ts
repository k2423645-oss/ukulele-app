import type { Database, Role, Song, Student, StudentBootstrap, StudentView } from './types'

/** 학생 토큰 응답에서 숨길 필드 제거 (SPEC 3.3). Worker가 응답 직전에 호출한다. */
export function toStudentView(s: Student): StudentView {
  const { memo: _m, phone: _p, guardianPhone: _g, pin: _pin, ...rest } = s
  return rest
}

/** 레슨곡 공개 대상인지: 전체 공개 · 본인 지정 · 본인 단체반 지정 */
export function songVisibleTo(song: Song, studentId: string, memberGroupIds: readonly string[]): boolean {
  const a = song.audience
  if (a.type === 'all') return true
  return a.studentIds.includes(studentId) || a.groupIds.some((g) => memberGroupIds.includes(g))
}

/**
 * 학생용 데이터 묶음 (SPEC 3.3 권한 필터링). Worker의 /api/bootstrap 이 그대로 사용한다.
 * 다른 학생의 이름·ID·기록이 결과 어디에도 남지 않게 잘라낸다.
 * - 일정: 본인이 포함된 것만, studentIds 는 본인만 남김
 * - 수업기록: 본인 것만, privateNote 제거
 * - 단체반: 이름만 (명단 제외)
 * - 레슨곡: 공개 대상인 것만, 대상 명단 제거
 */
export function buildStudentBootstrap(db: Database, studentId: string): StudentBootstrap | null {
  const student = db.students.find((s) => s.id === studentId)
  if (!student) return null

  const memberGroupIds = db.groups.filter((g) => g.studentIds.includes(studentId)).map((g) => g.id)
  const sessions = db.sessions
    .filter((s) => s.studentIds.includes(studentId))
    .map((s) => ({ ...s, studentIds: [studentId] }))
  const groupIds = new Set([...memberGroupIds, ...sessions.map((s) => s.groupId).filter((g): g is string => !!g)])

  return {
    student: toStudentView(student),
    settings: db.settings,
    sessions,
    logs: db.lessonLogs
      .filter((l) => l.studentId === studentId)
      .map(({ privateNote: _n, ...rest }) => rest),
    credits: db.credits.filter((c) => c.studentId === studentId),
    songs: db.songs
      .filter((s) => songVisibleTo(s, studentId, memberGroupIds))
      .map((s) => ({ ...s, audience: { type: s.audience.type, studentIds: [], groupIds: [] } })),
    groups: db.groups.filter((g) => groupIds.has(g.id)).map((g) => ({ id: g.id, name: g.name })),
  }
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
