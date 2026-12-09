// SPEC 4장 데이터 모델 (schemaVersion 1)

export type StudentStatus = 'active' | 'paused' | 'ended'

export interface PinHash {
  algo: 'PBKDF2-SHA256'
  iter: number
  salt: string // base64
  hash: string // base64
}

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
  pin: PinHash | null
  createdAt?: string
  updatedAt?: string
}

/** 학생 본인에게 내려가는 정보 — memo·phone·guardianPhone·pin 제거 (SPEC 3.3) */
export type StudentView = Omit<Student, 'memo' | 'phone' | 'guardianPhone' | 'pin'>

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

export interface Song {
  id: string
  startDate: string
  title: string
  artist: string
  body: string
  sheets: { url: string; name: string }[]
  videoUrl: string
  audience: { type: 'all' | 'selected'; studentIds: string[]; groupIds: string[] }
  pinned?: boolean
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
  name: string
  student: StudentView
}

export type Profile = AdminProfile | StudentProfile

/** 전체 데이터 묶음 (데이터 저장소 data/*.json) */
export interface Database {
  students: Student[]
  groups: Group[]
  sessions: Session[]
  lessonLogs: LessonLog[]
  credits: Credit[]
  songs: Song[]
  settings: Settings
}

/** 학생에게 보이는 단체반 정보 — 이름만 (다른 학생 명단 제외) */
export type GroupView = Pick<Group, 'id' | 'name'>

/** GET /api/bootstrap (학생) — 본인 데이터만 */
export interface StudentBootstrap {
  student: StudentView
  settings: Settings
  sessions: Session[]
  logs: LessonLog[]
  credits: Credit[]
  songs: Song[]
  groups: GroupView[]
}
