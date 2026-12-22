import type { AttendanceEntry, BatchOp, GroupInput, LogInput, SessionPatch, MaterialInput, StudentInput } from '../domain/ops'
import type { Scope, SessionDraft } from '../domain/recurrence'
import type { Credit, Database, Group, GroupStatus, Profile, Role, Session, Settings, Student, StudentBootstrap } from '../domain/types'

/** 로그인 세션 (운영에서는 JWT, 목업에서는 가짜 토큰) */
export interface AuthSession {
  token: string
  role: Role
  profile: Profile
  expiresAt: number // epoch ms
}

export type LoginErrorCode = 'INVALID_CREDENTIALS' | 'NOT_SET_UP' | 'NETWORK'

export class LoginError extends Error {
  constructor(
    public code: LoginErrorCode,
    message: string,
  ) {
    super(message)
  }
}

/** 변환기 결과 JSON (파일 이름 → 내용). 자료실은 materials.json, 또는 옛 레슨곡 songs.json(가져올 때 자료실로 옮김) */
export type ImportFiles = Partial<Record<'students' | 'groups' | 'sessions' | 'lessonLogs' | 'credits' | 'materials' | 'songs' | 'settings', unknown>>

/** GitHub 전용 모드에만 있는 기능 (SPEC 3.6·7.4). 목업에는 없다 */
export interface GitHubFeatures {
  /** 데이터 저장소에 meta.json 이 있는지 */
  isSetUp(): Promise<boolean>
  /** 처음 설정: meta.json·admin.enc·학생 파일을 만들어 한 커밋으로 올리고, 이 기기에 토큰 저장 */
  setup(
    input: { adminId: string; password: string; githubToken: string; files: ImportFiles },
    onProgress?: (done: number, total: number) => void,
  ): Promise<{ students: number }>
  /** 데이터 전체 바꿔 넣기 (관리자) */
  importData(token: string, files: ImportFiles, onProgress?: (done: number, total: number) => void): Promise<{ students: number }>
  /** 이 기기에서 저장할 수 있는지 (토큰 등록 여부) */
  canWrite(token: string): Promise<boolean>
  registerDeviceToken(token: string, githubToken: string): Promise<void>
  forgetDeviceToken(): void
  /** 저장소의 PBKDF2 반복 횟수 */
  kdfIterations(): Promise<number>
}

/** 백그라운드 저장 상태 (GitHub 전용 모드). 화면은 즉시 바뀌고 업로드는 뒤에서 한다 */
export interface SaveState {
  /** idle: 이번에 저장한 것 없음 · saving: 올릴 내용이 있음(기다리는 중 포함) · saved · error */
  phase: 'idle' | 'saving' | 'saved' | 'error'
  /** error 일 때 이유 */
  message?: string
  /** 아직 GitHub 에 올리지 못한 수정이 있음 (창을 닫으면 경고) */
  unsaved: boolean
  /** 다른 기기의 저장을 받아 화면 데이터가 바뀌면 1씩 증가 (화면 다시 그리기 신호) */
  version: number
  /** 한 번만 보여줄 안내 (예: 겹쳐서 저장하지 못한 수정) */
  notice?: { id: number; text: string }
}

export interface SaveSync {
  subscribe(listener: () => void): () => void
  get(): SaveState
  /** 실패한 저장 다시 시도 */
  retry(): void
}

/** 401 — 로그인 화면으로 보내야 하는 오류 */
export class AuthError extends Error {}

/**
 * 데이터 접근 인터페이스 (SPEC 2.3). 메서드 = SPEC 7장 API 1개.
 * 구현체: MockAdapter(로컬, seed + localStorage) · WorkerAdapter(운영, 다음 단계)
 * 검증 실패는 OpError(한국어 메시지)로 던진다.
 */
export interface DataAdapter {
  /** POST /api/login */
  login(loginId: string, password: string): Promise<AuthSession>
  /** GET /api/me — 토큰이 유효하지 않으면 null */
  me(token: string): Promise<Profile | null>
  /** GET /api/settings */
  getSettings(): Promise<Settings>
  /** GET /api/bootstrap (학생 토큰) — 본인 데이터만 */
  getStudentBootstrap(token: string): Promise<StudentBootstrap>

  // ── 관리자 (관리자 토큰만) ──
  /** GET /api/bootstrap (관리자) — 전체 (운영에서는 비밀번호 해시 제외) */
  getAdminData(token: string): Promise<Database>
  /** GET /api/export — 백업용 전체 데이터 (비밀번호 해시 포함) */
  exportData(token: string): Promise<Database>
  /** POST /api/sessions/bulk */
  createSessions(token: string, draft: SessionDraft): Promise<Session[]>
  /** PATCH /api/sessions/:id?scope= */
  updateSession(token: string, id: string, scope: Scope, patch: SessionPatch): Promise<void>
  /** DELETE /api/sessions/:id?scope= */
  deleteSession(token: string, id: string, scope: Scope): Promise<void>
  /** POST /api/sessions/batch */
  batchSessions(token: string, ids: string[], op: BatchOp): Promise<void>
  /** POST /api/sessions/:id/attendance (entries 가 비어 있으면 처리 취소) */
  saveAttendance(token: string, sessionId: string, entries: AttendanceEntry[]): Promise<void>
  /** POST /api/students — 비밀번호는 연락처 뒤 4자리(없으면 임의 4자리), 원문은 이때 한 번만 돌려준다 */
  createStudent(token: string, input: StudentInput): Promise<{ student: Student; pin: string }>
  /** PATCH /api/students/:id */
  updateStudent(token: string, id: string, input: StudentInput): Promise<void>
  /** DELETE /api/students/:id */
  deleteStudent(token: string, id: string): Promise<void>
  /** POST /api/students/:id/reset-pin */
  resetPin(token: string, id: string, mode: 'phone' | 'random'): Promise<{ pin: string }>
  /** POST /api/groups */
  createGroup(token: string, input: GroupInput): Promise<Group>
  /** PATCH /api/groups/:id — applyToFuture: 오늘 포함 이후 미처리 일정 명단도 갱신 (서버 기준 오늘) */
  updateGroup(token: string, id: string, input: GroupInput, applyToFuture: boolean): Promise<void>
  /** PATCH /api/groups/:id { status } — 사용 안 함 / 다시 사용 */
  setGroupStatus(token: string, id: string, status: GroupStatus): Promise<void>
  /** DELETE /api/groups/:id — 수업 기록이 있으면 거부 */
  deleteGroup(token: string, id: string): Promise<void>
  /** POST /api/credits */
  addCredit(token: string, input: Omit<Credit, 'id'>): Promise<void>
  /** DELETE /api/credits/:id */
  deleteCredit(token: string, id: string): Promise<void>
  /** POST·PATCH /api/logs[/:id] */
  saveLog(token: string, id: string | null, input: LogInput): Promise<void>
  /** DELETE /api/logs/:id */
  deleteLog(token: string, id: string): Promise<void>
  /** 자료실 항목 추가·수정 (PDF 는 미리 드라이브에 올린 뒤 그 정보만) → id */
  saveMaterial(token: string, id: string | null, input: MaterialInput): Promise<string>
  /** 자료실 항목 삭제 (드라이브 파일은 화면에서 먼저 휴지통으로) */
  deleteMaterial(token: string, id: string): Promise<void>
  /** PATCH /api/settings */
  updateSettings(token: string, patch: Partial<Settings>): Promise<void>
  /** 신청곡(Apps Script) 관리자 키 — admin.enc 안에 암호화 보관 (학생 파일·백업에는 없음, SPEC 7.5). 없으면 null */
  getRequestsKey(token: string): Promise<string | null>
  /** 신청곡 관리자 키 저장 (null = 지우기). 16자 미만이면 OpError */
  setRequestsKey(token: string, key: string | null): Promise<void>
  /** 백그라운드 저장 상태 (GitHub 전용 모드만. 목업은 저장이 바로 끝나므로 없음) */
  sync?: SaveSync
  /** GitHub 전용 모드 기능 (운영에만) */
  github?: GitHubFeatures
  /** 목업 전용: 샘플 데이터로 초기화 (운영에는 없음) */
  resetSampleData?(token: string): Promise<void>
}
