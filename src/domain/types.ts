// SPEC 4장 데이터 모델 (schemaVersion 1)

export type StudentStatus = 'active' | 'paused' | 'ended'

export interface Student {
  id: string
  loginId: string
  name: string
  phone: string
  guardianPhone: string
  gender: string
  registeredAt: string
  status: StudentStatus
  openingLessonCount: number
  openingRemaining: number
  memo: string
  color?: string
  /** 학생 비밀번호 원문 4자리 — admin.enc 안에만 (schemaVersion 3). 학생 파일 이름·키를 만드는 데 쓴다 */
  pin: string | null
  createdAt?: string
  updatedAt?: string
}

/** 학생 파일에 넣는 본인 정보 — 이름·아이디·성별·연락처·메모·비밀번호 없음 (SPEC 3.5) */
export type StudentPublic = Pick<Student, 'id' | 'registeredAt' | 'status' | 'openingLessonCount' | 'openingRemaining'>

export type GroupStatus = 'active' | 'inactive'

export interface Group {
  id: string
  name: string
  studentIds: string[]
  memo: string
  status: GroupStatus // schemaVersion 2 — inactive = "사용 안 함"
}

export type SessionState = 'scheduled' | 'done' | 'cancelled'

export interface Session {
  id: string
  date: string
  start: string
  durationMin: number
  type: 'private' | 'group'
  groupId: string | null
  studentIds: string[]
  seriesId: string | null
  makeupOf?: string | null
  location: string
  memo: string
  state: SessionState
}

export type LogStatus = 'completed' | 'same_day_cancel' | 'advance_cancel' | 'no_show' | 'makeup_done'

export interface LessonLog {
  id: string
  studentId: string
  sessionId: string | null
  date: string
  status: LogStatus
  progress: string
  comment: string
  privateNote?: string
  imported: boolean
  /** 회차 표기 직접 입력(예: "체험"). 비어 있으면 자동 번호 (schemaVersion 4) */
  label?: string
  /** 회차 번호·수업 횟수에서 제외 (schemaVersion 4, 기본 false) */
  excludeFromCount?: boolean
  /** 상태와 상관없이 잔여 회차를 차감하지 않음 (schemaVersion 4, 기본 false) */
  noDeduct?: boolean
  createdAt?: string
  updatedAt?: string
}

export interface Credit {
  id: string
  studentId: string
  date: string
  count: number
  note: string
}

/** 숨겨 둔 옛 레슨곡 (schemaVersion 4 까지) — 데이터 변환·가져오기에서 자료실(Material)로 옮길 때만 쓴다 */
export interface LegacySong {
  id: string
  startDate: string
  title: string
  artist: string
  body: string
  sheets: { url: string; name: string }[]
  videoUrl: string
  audience: Audience
  pinned?: boolean
  createdAt?: string
  updatedAt?: string
}

/** 공개 대상: 전체 또는 고른 학생·단체반 */
export interface Audience {
  type: 'all' | 'selected'
  studentIds: string[]
  groupIds: string[]
}

/** 악보 | 기타자료 (schemaVersion 6 — 예전 코드표·연습자료·기타는 기타자료로) */
export type MaterialCategory = 'sheet' | 'etc'

/** 자료실 PDF — 구글 드라이브(Apps Script)에 저장, 링크가 있는 모든 사용자 보기 (SPEC 4.6·7.6) */
export interface MaterialFile {
  /** 드라이브 파일 id */
  id: string
  url: string
  name: string
  /** 바이트 */
  size: number
}

/** 자료실 항목 (schemaVersion 5) */
export interface Material {
  id: string
  title: string
  category: MaterialCategory
  description: string
  file: MaterialFile | null
  /** https:// 만, 없으면 빈칸 */
  link: string
  audience: Audience
  /** 등록일 YYYY-MM-DD */
  date: string
  createdAt?: string
  updatedAt?: string
}

export interface Settings {
  appName: string
  labels: { songs: string }
  timezone: string
  defaultDurationMin: number
  lowRemainingThreshold: number
  deductRules: Record<LogStatus, boolean>
  schemaVersion: number
}

export type Role = 'admin' | 'student'

export interface AdminProfile {
  role: 'admin'
  id: 'admin'
  name: string
}

export interface StudentProfile {
  role: 'student'
  id: string
  /** 화면 인사말용 — 학생이 로그인할 때 입력한 아이디 (학생 파일에는 이름이 없음) */
  name: string
}

export type Profile = AdminProfile | StudentProfile

/** 전체 데이터 묶음 (데이터 저장소 data/*.json) */
export interface Database {
  students: Student[]
  groups: Group[]
  sessions: Session[]
  lessonLogs: LessonLog[]
  credits: Credit[]
  materials: Material[]
  settings: Settings
}

/** 학생에게 보이는 단체반 정보 — 이름만 (다른 학생 명단 제외) */
export type GroupView = Pick<Group, 'id' | 'name'>

/** 학생 파일(students/<id>.enc)의 내용 — 본인 데이터만, SPEC 3.5 */
export interface StudentBootstrap {
  student: StudentPublic
  settings: Settings
  sessions: Session[]
  logs: LessonLog[]
  credits: Credit[]
  /** 공개 대상인 자료실 항목만 (대상 명단은 비움) */
  materials: Material[]
  groups: GroupView[]
}
