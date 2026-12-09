import type { Database, Role, Song, Student, StudentBootstrap, StudentPublic } from './types'

/** 학생 파일에 넣는 본인 정보 — 꼭 필요한 숫자·날짜만 (SPEC 3.5) */
export function toStudentPublic(s: Student): StudentPublic {
  return { id: s.id, registeredAt: s.registeredAt, status: s.status, openingLessonCount: s.openingLessonCount, openingRemaining: s.openingRemaining }
}

/** 레슨곡 공개 대상인지: 전체 공개 · 본인 지정 · 본인 단체반 지정 */
export function songVisibleTo(song: Song, studentId: string, memberGroupIds: readonly string[]): boolean {
  const a = song.audience
  if (a.type === 'all') return true
  return a.studentIds.includes(studentId) || a.groupIds.some((g) => memberGroupIds.includes(g))
}

/**
 * 학생 파일(students/<id>.enc)에 넣을 묶음 (SPEC 3.5). 암호가 풀려도 드러나는 것이 최소가 되도록 잘라낸다.
 * - 본인 정보: 등록일·상태·회차 계산용 숫자만 (이름·아이디·성별·연락처·메모·비밀번호 없음)
 * - 일정: 본인이 포함된 것만, studentIds 는 본인만, 장소·메모 비움
 * - 수업기록: 본인 것만, privateNote 제거
 * - 충전: 날짜·횟수만 (메모 비움)
 * - 단체반: 이름만 (명단 제외)
 * - 레슨곡: 공개 대상인 것만, 대상 명단 제거
 */
export function buildStudentBootstrap(db: Database, studentId: string): StudentBootstrap | null {
  const student = db.students.find((s) => s.id === studentId)
  if (!student) return null

  const memberGroupIds = db.groups.filter((g) => g.studentIds.includes(studentId)).map((g) => g.id)
  const sessions = db.sessions
    .filter((s) => s.studentIds.includes(studentId))
    .map((s) => ({ ...s, studentIds: [studentId], location: '', memo: '' }))
  const groupIds = new Set([...memberGroupIds, ...sessions.map((s) => s.groupId).filter((g): g is string => !!g)])

  return {
    student: toStudentPublic(student),
    settings: db.settings,
    sessions,
    logs: db.lessonLogs
      .filter((l) => l.studentId === studentId)
      // privateNote 제거, updatedAt 제거(비공개 메모만 고쳐도 학생 파일을 다시 올리지 않도록)
      .map(({ privateNote: _n, updatedAt: _u, ...rest }) => rest),
    credits: db.credits.filter((c) => c.studentId === studentId).map((c) => ({ ...c, note: '' })),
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
