// 관리자 홈 집계 (SPEC 5.3) — 금액 항목 없음
import { addMinutes } from './date'
import { computeCounts, isDeducted } from './counts'
import type { Database, LessonLog, LogStatus, Session, Student } from './types'

/**
 * 관리자 홈 월간 현황 (SPEC 5.3). 카드 숫자 = 각 목록의 길이 — 숫자와 목록이 항상 같도록 이 함수 하나만 쓴다.
 * 이관 기록(imported)은 수업 횟수 계산(SPEC 4.8)과 같이 빼고 센다.
 */
export interface MonthReport {
  ym: string // 'YYYY-MM'
  /** 신규 등록: 등록일이 해당 월인 학생 (등록일 순) */
  newStudents: { student: Student; remaining: number }[]
  /** 레슨 회원: 해당 월 일정(취소 제외) 1건 이상 + 수강중 학생 (잔여 적은 순) */
  lessonMembers: { student: Student; done: number; planned: number; remaining: number; low: boolean }[]
  /** 레슨 완료: 해당 월 수업 완료·보강 완료 기록 (날짜순) */
  completed: { log: LessonLog; student: Student }[]
  /** 레슨 완료 학생별 요약 (많은 순) */
  completedByStudent: { student: Student; count: number }[]
  /** 취소: 해당 월 당일 취소·사전 취소·결석 기록 (날짜순). deducted = 차감 규칙상 차감, makeup = 연결된 보강 일정 */
  cancelled: { log: LessonLog; student: Student; deducted: boolean; makeup: Session | null }[]
}

export type MonthKind = 'newStudents' | 'lessonMembers' | 'completed' | 'cancelled'

const DONE: ReadonlySet<LogStatus> = new Set(['completed', 'makeup_done'])
const CANCEL: ReadonlySet<LogStatus> = new Set(['same_day_cancel', 'advance_cancel', 'no_show'])
const byLogDate = (a: LessonLog, b: LessonLog) => a.date.localeCompare(b.date) || (a.createdAt ?? '').localeCompare(b.createdAt ?? '') || a.id.localeCompare(b.id)

export function monthReport(db: Database, ym: string): MonthReport {
  const students = new Map(db.students.map((s) => [s.id, s]))
  const counts = new Map(db.students.map((s) => [s.id, computeCounts(s, db.lessonLogs, db.credits, db.settings.deductRules)]))
  const remaining = (id: string) => counts.get(id)!.remaining
  const inMonth = (date: string) => date.startsWith(ym + '-')
  const logs = db.lessonLogs.filter((l) => !l.imported && inMonth(l.date) && students.has(l.studentId)).sort(byLogDate)

  const newStudents = db.students
    .filter((s) => inMonth(s.registeredAt))
    .sort((a, b) => a.registeredAt.localeCompare(b.registeredAt) || a.name.localeCompare(b.name, 'ko'))
    .map((student) => ({ student, remaining: remaining(student.id) }))

  // 레슨 회원: 학생별 이번 달 일정(취소 제외) 수와 그중 완료·보강 완료로 처리한 수
  const planned = new Map<string, number>()
  const done = new Map<string, number>()
  for (const s of db.sessions) {
    if (!inMonth(s.date) || s.state === 'cancelled') continue
    for (const id of s.studentIds) {
      planned.set(id, (planned.get(id) ?? 0) + 1)
      const log = db.lessonLogs.find((l) => l.sessionId === s.id && l.studentId === id)
      if (log && DONE.has(log.status)) done.set(id, (done.get(id) ?? 0) + 1)
    }
  }
  const lessonMembers = db.students
    .filter((s) => s.status === 'active' && (planned.get(s.id) ?? 0) > 0)
    .map((student) => ({
      student,
      done: done.get(student.id) ?? 0,
      planned: planned.get(student.id)!,
      remaining: remaining(student.id),
      low: remaining(student.id) <= db.settings.lowRemainingThreshold,
    }))
    .sort((a, b) => a.remaining - b.remaining || a.student.name.localeCompare(b.student.name, 'ko'))

  const completed = logs.filter((l) => DONE.has(l.status)).map((log) => ({ log, student: students.get(log.studentId)! }))
  const per = new Map<string, number>()
  for (const c of completed) per.set(c.student.id, (per.get(c.student.id) ?? 0) + 1)
  const completedByStudent = [...per]
    .map(([id, count]) => ({ student: students.get(id)!, count }))
    .sort((a, b) => b.count - a.count || a.student.name.localeCompare(b.student.name, 'ko'))

  const cancelled = logs
    .filter((l) => CANCEL.has(l.status))
    .map((log) => ({
      log,
      student: students.get(log.studentId)!,
      deducted: isDeducted(log, db.settings.deductRules),
      makeup:
        (log.sessionId && db.sessions.find((s) => s.makeupOf === log.sessionId && s.studentIds.includes(log.studentId))) || null,
    }))

  return { ym, newStudents, lessonMembers, completed, completedByStudent, cancelled }
}

/** 카드 숫자 = 목록 길이 */
export function monthCounts(r: MonthReport): Record<MonthKind, number> {
  return {
    newStudents: r.newStudents.length,
    lessonMembers: r.lessonMembers.length,
    completed: r.completed.length,
    cancelled: r.cancelled.length,
  }
}

const byTime = (a: Session, b: Session) => (a.date + a.start).localeCompare(b.date + b.start)

/** 오늘의 레슨: 시간순 + 처리 수 */
export function todaysLessons(sessions: readonly Session[], today: string) {
  const list = sessions.filter((s) => s.date === today).sort(byTime)
  return { list, processed: list.filter((s) => s.state !== 'scheduled').length }
}

/** 처리하지 않은 지난 수업: 예정 상태인데 끝나는 시각이 지났음 (오래된 순) */
export function unprocessedSessions(sessions: readonly Session[], now: { date: string; time: string }): Session[] {
  return sessions
    .filter(
      (s) =>
        s.state === 'scheduled' &&
        (s.date < now.date || (s.date === now.date && addMinutes(s.start, s.durationMin) <= now.time)),
    )
    .sort(byTime)
}

// 캘린더 학생 칩 색 (student.color 가 없으면 id로 자동 배정, 흰 글씨 대비 확보한 진한 톤)
const PALETTE = ['#D9480F', '#2B8A3E', '#1971C2', '#9C36B5', '#C2255C', '#0C8599', '#5F3DC4', '#E67700']

export function studentColor(s: { id: string; color?: string }): string {
  if (s.color) return s.color
  let h = 0
  for (const ch of s.id) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return PALETTE[h % PALETTE.length]
}
