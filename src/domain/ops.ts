// 데이터 변경 연산 (Database → 새 Database). MockAdapter와 Worker가 같이 쓰는 순수 함수.
// 입력 검증 실패는 OpError(한국어 메시지)로 던진다.
import { sameLoginId } from './auth'
import { addDays } from './date'
import { OpError } from './errors'
import { nextIdGen } from './ids'
import { buildSessions, scopeTargets, type Scope, type SessionDraft } from './recurrence'
import { isValidLinkUrl, MATERIAL_CATEGORIES, MATERIAL_LIMITS } from './materials'
import type { Credit, Database, Group, GroupStatus, LessonLog, LogStatus, Material, Session, Settings, Student } from './types'

const clone = (db: Database): Database => structuredClone(db)

// ───────── 일정 ─────────

export function createSessions(db: Database, draft: SessionDraft): { db: Database; created: Session[] } {
  if (draft.mode === 'group' ? !draft.groupId : draft.studentIds.length === 0)
    throw new OpError('NO_TARGET', '수업 대상을 선택해 주세요.')
  if (draft.mode === 'group' && db.groups.find((g) => g.id === draft.groupId)?.status === 'inactive')
    throw new OpError('GROUP_INACTIVE', '사용 안 함으로 바꾼 반이에요. 다시 사용으로 바꾼 뒤 일정을 추가해 주세요.')
  if (!/^\d{2}:\d{2}$/.test(draft.start)) throw new OpError('BAD_TIME', '시작 시간을 확인해 주세요.')
  if (!(draft.durationMin > 0)) throw new OpError('BAD_DURATION', '수업 시간을 확인해 주세요.')
  const next = clone(db)
  const newId = nextIdGen(next.sessions.map((s) => s.id), 'ses_', 5)
  const seriesIds = next.sessions.map((s) => s.seriesId).filter((x): x is string => !!x)
  const newSeries = nextIdGen(seriesIds, 'series_', 3)
  const { sessions } = buildSessions(draft, next.groups, newId, newSeries)
  if (!sessions.length) throw new OpError('NO_DATES', '만들 일정이 없어요. 반복 조건을 확인해 주세요.')
  next.sessions.push(...sessions)
  return { db: next, created: sessions }
}

export type SessionPatch = Partial<Pick<Session, 'date' | 'start' | 'durationMin' | 'location' | 'memo'>>

export function updateSessions(db: Database, id: string, scope: Scope, patch: SessionPatch): Database {
  if (patch.date !== undefined && scope !== 'one')
    throw new OpError('DATE_SCOPE', '날짜 변경은 "이 일정만"으로 할 수 있어요.')
  const next = clone(db)
  const ids = new Set(scopeTargets(next.sessions, id, scope).map((s) => s.id))
  if (!ids.size) throw new OpError('NOT_FOUND', '일정을 찾을 수 없어요.')
  next.sessions = next.sessions.map((s) => (ids.has(s.id) ? { ...s, ...patch } : s))
  // 수업 기록 날짜도 일정과 맞춘다
  if (patch.date) next.lessonLogs = next.lessonLogs.map((l) => (l.sessionId && ids.has(l.sessionId) ? { ...l, date: patch.date! } : l))
  return next
}

/** 일정 삭제. 연결된 수업 기록은 남기고 연결만 끊는다. */
function removeSessions(next: Database, ids: Set<string>) {
  next.sessions = next.sessions.filter((s) => !ids.has(s.id))
  next.lessonLogs = next.lessonLogs.map((l) => (l.sessionId && ids.has(l.sessionId) ? { ...l, sessionId: null } : l))
}

export function deleteSessions(db: Database, id: string, scope: Scope): Database {
  const next = clone(db)
  const ids = new Set(scopeTargets(next.sessions, id, scope).map((s) => s.id))
  if (!ids.size) throw new OpError('NOT_FOUND', '일정을 찾을 수 없어요.')
  removeSessions(next, ids)
  return next
}

export type BatchOp = { op: 'move'; days: number } | { op: 'retime'; start: string } | { op: 'delete' }

/** 일괄 선택 작업 (SPEC 7 POST /api/sessions/batch) */
export function batchSessions(db: Database, ids: readonly string[], op: BatchOp): Database {
  const next = clone(db)
  const set = new Set(ids)
  if (op.op === 'delete') {
    removeSessions(next, set)
    return next
  }
  if (op.op === 'retime' && !/^\d{2}:\d{2}$/.test(op.start)) throw new OpError('BAD_TIME', '시간을 확인해 주세요.')
  next.sessions = next.sessions.map((s) => {
    if (!set.has(s.id)) return s
    return op.op === 'move' ? { ...s, date: addDays(s.date, op.days) } : { ...s, start: op.start }
  })
  if (op.op === 'move') {
    const dateOf = new Map(next.sessions.map((s) => [s.id, s.date]))
    next.lessonLogs = next.lessonLogs.map((l) => (l.sessionId && set.has(l.sessionId) ? { ...l, date: dateOf.get(l.sessionId)! } : l))
  }
  return next
}

// ───────── 수업 처리 ─────────

export interface AttendanceEntry {
  studentId: string
  status: LogStatus
  progress: string
  comment: string
  privateNote: string
  /** 회차 표기·회차 번호 제외·차감 안 함 (없으면 기본값) */
  label?: string
  excludeFromCount?: boolean
  noDeduct?: boolean
}

/** 기록의 회차 표기·제외·차감 안 함 값 정리 (빠지면 기본값) */
function logFlags(e: { label?: string; excludeFromCount?: boolean; noDeduct?: boolean }) {
  return { label: (e.label ?? '').trim(), excludeFromCount: !!e.excludeFromCount, noDeduct: !!e.noDeduct }
}

/** 수업 기록의 v4 필드 기본값 채우기 (있는 값은 유지) — 데이터 변환·seed 공용 */
export function normalizeLog(l: LessonLog): LessonLog {
  return { ...l, label: l.label ?? '', excludeFromCount: l.excludeFromCount ?? false, noDeduct: l.noDeduct ?? false }
}

const CANCEL: ReadonlySet<LogStatus> = new Set(['same_day_cancel', 'advance_cancel'])

/**
 * 수업 처리 → 학생별 lessonLog 생성/수정, session.state 갱신 (SPEC 5.3).
 * 모두 취소(당일·사전)면 cancelled, 그 외(결석 포함)는 done.
 */
export function applyAttendance(db: Database, sessionId: string, entries: readonly AttendanceEntry[], nowIso: string): Database {
  const next = clone(db)
  const session = next.sessions.find((s) => s.id === sessionId)
  if (!session) throw new OpError('NOT_FOUND', '일정을 찾을 수 없어요.')
  if (!entries.length) throw new OpError('NO_ENTRIES', '처리할 학생이 없어요.')
  const newLogId = nextIdGen(next.lessonLogs.map((l) => l.id), 'log_', 5)

  for (const e of entries) {
    const existing = next.lessonLogs.find((l) => l.sessionId === sessionId && l.studentId === e.studentId)
    const fields = { status: e.status, progress: e.progress.trim(), comment: e.comment.trim(), privateNote: e.privateNote.trim(), ...logFlags(e) }
    if (existing) Object.assign(existing, fields, { date: session.date, updatedAt: nowIso })
    else
      next.lessonLogs.push({
        id: newLogId(),
        studentId: e.studentId,
        sessionId,
        date: session.date,
        ...fields,
        imported: false,
        createdAt: nowIso,
        updatedAt: nowIso,
      })
  }
  // 처리에서 빠진 학생(명단 변경)의 기존 기록은 그대로 둔다
  session.state = entries.every((e) => CANCEL.has(e.status)) ? 'cancelled' : 'done'
  return next
}

/** 처리 취소: 기록 삭제 + 예정으로 되돌림 */
export function resetAttendance(db: Database, sessionId: string): Database {
  const next = clone(db)
  next.lessonLogs = next.lessonLogs.filter((l) => l.sessionId !== sessionId)
  next.sessions = next.sessions.map((s) => (s.id === sessionId ? { ...s, state: 'scheduled' } : s))
  return next
}

// ───────── 학생 ─────────

export type StudentInput = Pick<
  Student,
  'name' | 'loginId' | 'phone' | 'guardianPhone' | 'gender' | 'registeredAt' | 'status' | 'openingLessonCount' | 'openingRemaining' | 'memo'
> & { color?: string }

/** 비밀번호 원천: 연락처 뒤 4자리 → 없으면 보호자 연락처 뒤 4자리 (SPEC 3.1, 변환기와 동일) */
export function pinFromPhones(phone: string, guardianPhone: string): string | null {
  const digits = (v: string) => v.replace(/\D/g, '')
  const src = digits(phone) || digits(guardianPhone)
  return src.length >= 4 ? src.slice(-4) : null
}

function validateStudent(db: Database, input: StudentInput, selfId?: string) {
  if (!input.name.trim()) throw new OpError('NO_NAME', '이름을 입력해 주세요.')
  if (!input.loginId.trim()) throw new OpError('NO_LOGIN_ID', '로그인 아이디를 입력해 주세요.')
  if (db.students.some((s) => s.id !== selfId && sameLoginId(s.loginId, input.loginId)))
    throw new OpError('DUPLICATE_LOGIN_ID', `"${input.loginId.trim()}"는 이미 쓰는 아이디예요. 김하은2처럼 다르게 정해 주세요.`)
  for (const n of [input.openingLessonCount, input.openingRemaining])
    if (!Number.isInteger(n) || n < 0) throw new OpError('BAD_COUNT', '횟수는 0 이상의 정수로 입력해 주세요.')
}

const trimStudent = (i: StudentInput): StudentInput => ({ ...i, name: i.name.trim(), loginId: i.loginId.trim(), memo: i.memo.trim() })

export function createStudent(db: Database, input: StudentInput, pin: string | null, nowIso: string): { db: Database; student: Student } {
  validateStudent(db, input)
  const next = clone(db)
  const id = nextIdGen(next.students.map((s) => s.id), 's_', 3)()
  const student: Student = { id, ...trimStudent(input), pin, createdAt: nowIso, updatedAt: nowIso }
  next.students.push(student)
  return { db: next, student }
}

export function updateStudent(db: Database, id: string, input: StudentInput, nowIso: string): Database {
  validateStudent(db, input, id)
  const next = clone(db)
  const s = next.students.find((x) => x.id === id)
  if (!s) throw new OpError('NOT_FOUND', '학생을 찾을 수 없어요.')
  Object.assign(s, trimStudent(input), { updatedAt: nowIso })
  return next
}

export function setStudentPin(db: Database, id: string, pin: string | null, nowIso: string): Database {
  const next = clone(db)
  const s = next.students.find((x) => x.id === id)
  if (!s) throw new OpError('NOT_FOUND', '학생을 찾을 수 없어요.')
  s.pin = pin
  s.updatedAt = nowIso
  return next
}

/** 학생 삭제: 기록·충전 내역 삭제, 단체반·일정 명단에서 제거 (명단이 빈 일정은 삭제) */
export function deleteStudent(db: Database, id: string): Database {
  const next = clone(db)
  if (!next.students.some((s) => s.id === id)) throw new OpError('NOT_FOUND', '학생을 찾을 수 없어요.')
  next.students = next.students.filter((s) => s.id !== id)
  next.lessonLogs = next.lessonLogs.filter((l) => l.studentId !== id)
  next.credits = next.credits.filter((c) => c.studentId !== id)
  next.groups = next.groups.map((g) => ({ ...g, studentIds: g.studentIds.filter((x) => x !== id) }))
  next.sessions = next.sessions
    .map((s) => ({ ...s, studentIds: s.studentIds.filter((x) => x !== id) }))
    .filter((s) => s.studentIds.length > 0)
  next.materials = next.materials.map((m) => ({ ...m, audience: { ...m.audience, studentIds: m.audience.studentIds.filter((x) => x !== id) } }))
  return next
}

// ───────── 단체반 ─────────

export type GroupInput = Pick<Group, 'name' | 'studentIds' | 'memo'>

function validateGroup(db: Database, input: GroupInput, selfId?: string) {
  const name = input.name.trim()
  if (!name) throw new OpError('NO_NAME', '반 이름을 입력해 주세요.')
  if (db.groups.some((g) => g.id !== selfId && g.name.trim() === name))
    throw new OpError('DUPLICATE_GROUP', `"${name}"은 이미 있는 반 이름이에요.`)
  if (!input.studentIds.length) throw new OpError('NO_MEMBERS', '학생을 한 명 이상 선택해 주세요.')
  if (input.studentIds.some((id) => !db.students.some((s) => s.id === id)))
    throw new OpError('NOT_FOUND', '명단에 없는 학생이 있어요. 새로고침 후 다시 시도해 주세요.')
}

const cleanGroup = (i: GroupInput): GroupInput => ({ name: i.name.trim(), studentIds: [...new Set(i.studentIds)], memo: i.memo.trim() })

export function createGroup(db: Database, input: GroupInput): { db: Database; group: Group } {
  validateGroup(db, input)
  const next = clone(db)
  const group: Group = { id: nextIdGen(next.groups.map((g) => g.id), 'g_', 3)(), ...cleanGroup(input), status: 'active' }
  next.groups.push(group)
  return { db: next, group }
}

/** 명단 변경을 반영할 수 있는 일정: 이 반의 미처리 일정 중 오늘 포함 이후 */
export function futureGroupSessions(db: Database, groupId: string, today: string): Session[] {
  return db.sessions.filter((s) => s.groupId === groupId && s.state === 'scheduled' && s.date >= today)
}

/** 이 반 일정에 연결된 수업 기록이 있는지 (있으면 삭제 대신 "사용 안 함") */
export function groupHasLogs(db: Database, groupId: string): boolean {
  const ids = new Set(db.sessions.filter((s) => s.groupId === groupId).map((s) => s.id))
  return db.lessonLogs.some((l) => l.sessionId !== null && ids.has(l.sessionId))
}

/**
 * 반 정보·명단 수정. applyToFuture 면 오늘 포함 이후 미처리 일정의 studentIds 를 새 명단으로 바꾼다.
 * 처리한 일정·지난 일정은 생성 시점 명단 그대로 둔다 (SPEC 4.2).
 */
export function updateGroup(db: Database, id: string, input: GroupInput, applyToFuture: boolean, today: string): Database {
  validateGroup(db, input, id)
  const next = clone(db)
  const g = next.groups.find((x) => x.id === id)
  if (!g) throw new OpError('NOT_FOUND', '반을 찾을 수 없어요.')
  Object.assign(g, cleanGroup(input))
  if (applyToFuture) {
    const ids = new Set(futureGroupSessions(next, id, today).map((s) => s.id))
    next.sessions = next.sessions.map((s) => (ids.has(s.id) ? { ...s, studentIds: [...g.studentIds] } : s))
  }
  return next
}

export function setGroupStatus(db: Database, id: string, status: GroupStatus): Database {
  const next = clone(db)
  const g = next.groups.find((x) => x.id === id)
  if (!g) throw new OpError('NOT_FOUND', '반을 찾을 수 없어요.')
  g.status = status
  return next
}

/** 기록이 없는 반만 삭제. 그 반의 일정과 레슨곡 공개 대상에서도 뺀다. */
export function deleteGroup(db: Database, id: string): Database {
  if (!db.groups.some((g) => g.id === id)) throw new OpError('NOT_FOUND', '반을 찾을 수 없어요.')
  if (groupHasLogs(db, id))
    throw new OpError('GROUP_HAS_LOGS', '수업 기록이 있는 반은 삭제할 수 없어요. "사용 안 함"으로 바꿔 주세요.')
  const next = clone(db)
  next.groups = next.groups.filter((g) => g.id !== id)
  next.sessions = next.sessions.filter((s) => s.groupId !== id)
  next.materials = next.materials.map((m) => ({ ...m, audience: { ...m.audience, groupIds: m.audience.groupIds.filter((g) => g !== id) } }))
  return next
}

// ───────── 회차 충전 ─────────

export function addCredit(db: Database, input: Omit<Credit, 'id'>): Database {
  if (!Number.isInteger(input.count) || input.count === 0) throw new OpError('BAD_COUNT', '충전 횟수를 확인해 주세요.')
  if (!db.students.some((s) => s.id === input.studentId)) throw new OpError('NOT_FOUND', '학생을 찾을 수 없어요.')
  const next = clone(db)
  next.credits.push({ id: nextIdGen(next.credits.map((c) => c.id), 'cr_', 3)(), ...input, note: input.note.trim() })
  return next
}

export function deleteCredit(db: Database, id: string): Database {
  const next = clone(db)
  next.credits = next.credits.filter((c) => c.id !== id)
  return next
}

// ───────── 수업 기록 (수동) ─────────

export type LogInput = Pick<LessonLog, 'studentId' | 'date' | 'status' | 'progress' | 'comment' | 'privateNote' | 'label' | 'excludeFromCount' | 'noDeduct'>

export function saveLog(db: Database, id: string | null, input: LogInput, nowIso: string): Database {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) throw new OpError('BAD_DATE', '날짜를 확인해 주세요.')
  const next = clone(db)
  const fields = { ...input, progress: input.progress.trim(), comment: input.comment.trim(), privateNote: (input.privateNote ?? '').trim(), ...logFlags(input) }
  if (id) {
    const l = next.lessonLogs.find((x) => x.id === id)
    if (!l) throw new OpError('NOT_FOUND', '기록을 찾을 수 없어요.')
    Object.assign(l, fields, { updatedAt: nowIso })
  } else {
    next.lessonLogs.push({
      id: nextIdGen(next.lessonLogs.map((l) => l.id), 'log_', 5)(),
      sessionId: null,
      ...fields,
      imported: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    })
  }
  return next
}

export function deleteLog(db: Database, id: string): Database {
  const next = clone(db)
  const log = next.lessonLogs.find((l) => l.id === id)
  next.lessonLogs = next.lessonLogs.filter((l) => l.id !== id)
  // 일정에 연결된 마지막 기록을 지우면 일정은 다시 '예정'
  if (log?.sessionId && !next.lessonLogs.some((l) => l.sessionId === log.sessionId))
    next.sessions = next.sessions.map((s) => (s.id === log.sessionId ? { ...s, state: 'scheduled' } : s))
  return next
}

// ───────── 자료실 ─────────

export type MaterialInput = Omit<Material, 'id' | 'createdAt' | 'updatedAt'>

/** 자료 추가·수정 (SPEC 4.6). PDF 는 미리 드라이브에 올리고 그 정보(file)만 저장한다 */
export function saveMaterial(db: Database, id: string | null, input: MaterialInput, nowIso: string): { db: Database; id: string } {
  const title = input.title.trim()
  if (!title) throw new OpError('NO_TITLE', '제목을 입력해 주세요.')
  if (title.length > MATERIAL_LIMITS.title) throw new OpError('TOO_LONG', `제목은 ${MATERIAL_LIMITS.title}자까지 쓸 수 있어요.`)
  if (!MATERIAL_CATEGORIES.includes(input.category)) throw new OpError('BAD_CATEGORY', '분류를 골라 주세요.')
  const description = input.description.trim()
  if (description.length > MATERIAL_LIMITS.description) throw new OpError('TOO_LONG', `설명은 ${MATERIAL_LIMITS.description}자까지 쓸 수 있어요.`)
  const link = input.link.trim()
  if (link && (!isValidLinkUrl(link) || link.length > MATERIAL_LIMITS.link)) throw new OpError('BAD_URL', '링크 주소를 확인해 주세요. https:// 로 시작해야 해요.')
  if (input.file && (!input.file.id || !isValidLinkUrl(input.file.url))) throw new OpError('BAD_FILE', '파일 정보가 맞지 않아요. 다시 올려 주세요.')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) throw new OpError('BAD_DATE', '등록일을 확인해 주세요.')
  if (input.audience.type === 'selected' && !input.audience.studentIds.length && !input.audience.groupIds.length)
    throw new OpError('NO_AUDIENCE', '공개할 학생이나 단체반을 선택해 주세요.')
  const clean: MaterialInput = {
    title,
    category: input.category,
    description,
    file: input.file ? { id: input.file.id, url: input.file.url, name: input.file.name, size: input.file.size } : null,
    link,
    audience: input.audience.type === 'all' ? { type: 'all', studentIds: [], groupIds: [] } : input.audience,
    date: input.date,
  }
  const next = clone(db)
  if (id) {
    const m = next.materials.find((x) => x.id === id)
    if (!m) throw new OpError('NOT_FOUND', '자료를 찾을 수 없어요.')
    Object.assign(m, clean, { updatedAt: nowIso })
    return { db: next, id }
  }
  const newId = nextIdGen(next.materials.map((m) => m.id), 'mat_', 3)()
  next.materials.push({ id: newId, ...clean, createdAt: nowIso, updatedAt: nowIso })
  return { db: next, id: newId }
}

export function deleteMaterial(db: Database, id: string): Database {
  const next = clone(db)
  next.materials = next.materials.filter((m) => m.id !== id)
  return next
}

// ───────── 설정 ─────────

export function updateSettings(db: Database, patch: Partial<Omit<Settings, 'schemaVersion' | 'timezone'>>): Database {
  const next = clone(db)
  const s = { ...next.settings, ...patch }
  if (!s.appName.trim()) throw new OpError('NO_APP_NAME', '앱 이름을 입력해 주세요.')
  if (!s.labels.songs.trim()) throw new OpError('NO_LABEL', '메뉴 이름을 입력해 주세요.')
  if (!(s.defaultDurationMin > 0)) throw new OpError('BAD_DURATION', '기본 수업 시간을 확인해 주세요.')
  if (!Number.isInteger(s.lowRemainingThreshold) || s.lowRemainingThreshold < 0)
    throw new OpError('BAD_THRESHOLD', '잔여 경고 기준을 확인해 주세요.')
  next.settings = { ...s, appName: s.appName.trim(), labels: { songs: s.labels.songs.trim() } }
  return next
}

export type { Scope } from './recurrence'
