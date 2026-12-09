// 관리자 홈 집계 (SPEC 5.3) — 금액 항목 없음
import { addMinutes } from './date'
import type { Database, LogStatus, Session } from './types'

export interface MonthStats {
  newStudents: number // 이번 달 신규 등록
  activeStudents: number // 레슨 회원 수 (수강중)
  completed: number // 레슨 완료 수 (수업 완료·보강 완료)
  cancelled: number // 취소 수 (당일·사전 취소)
}

const DONE: ReadonlySet<LogStatus> = new Set(['completed', 'makeup_done'])
const CANCEL: ReadonlySet<LogStatus> = new Set(['same_day_cancel', 'advance_cancel'])

export function monthStats(db: Database, today: string): MonthStats {
  const ym = today.slice(0, 7)
  const logs = db.lessonLogs.filter((l) => !l.imported && l.date.startsWith(ym))
  return {
    newStudents: db.students.filter((s) => s.registeredAt.startsWith(ym)).length,
    activeStudents: db.students.filter((s) => s.status === 'active').length,
    completed: logs.filter((l) => DONE.has(l.status)).length,
    cancelled: logs.filter((l) => CANCEL.has(l.status)).length,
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
