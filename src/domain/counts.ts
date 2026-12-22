// SPEC 4.8 계산 규칙 — 프론트·Worker 공용 순수 함수
import type { Credit, LessonLog, LogStatus, Settings, Student } from './types'

export const LOG_STATUS_LABEL: Record<LogStatus, string> = {
  completed: '수업 완료',
  same_day_cancel: '당일 취소',
  advance_cancel: '사전 취소',
  no_show: '결석',
  makeup_done: '보강 완료',
}

/** 수업 횟수에 들어가는 상태 (회차 번호도 이 상태만 붙는다) */
export const ATTENDED: ReadonlySet<LogStatus> = new Set(['completed', 'makeup_done'])

export interface Counts {
  lessonCount: number // 수업 횟수
  used: number // 사용 회차 (도입 전 수업 포함)
  charged: number // 충전 회차 (도입 전 수업 포함)
  remaining: number // 잔여 회차 (음수 허용)
}

/** 수업 횟수·회차 번호에 들어가는 기록 (이관 여부는 따로 본다) */
export function countsAsLesson(l: Pick<LessonLog, 'status' | 'excludeFromCount'>): boolean {
  return ATTENDED.has(l.status) && !l.excludeFromCount
}

/** 잔여 회차를 차감하는 기록 — "차감 안 함"이면 상태와 상관없이 차감하지 않음 */
export function isDeducted(l: Pick<LessonLog, 'status' | 'noDeduct'>, deductRules: Settings['deductRules']): boolean {
  return !l.noDeduct && deductRules[l.status]
}

/** 화면에 보이는 회차 표기: 직접 입력한 표기가 있으면 그 글자, 없으면 "n회차", 둘 다 없으면 null */
export function logLabel(log: Pick<LessonLog, 'label'>, number: number | null): string | null {
  const custom = log.label?.trim()
  if (custom) return custom
  return number !== null ? `${number}회차` : null
}

type CountStudent = Pick<Student, 'id' | 'openingLessonCount' | 'openingRemaining'>

/**
 * 대상 기록 = studentId 일치 && imported == false
 * 수업 횟수 = openingLessonCount + count(status ∈ {completed, makeup_done} && !excludeFromCount)
 * 사용 회차 = openingLessonCount + count(deductRules[status] == true && !noDeduct)
 * 충전 회차 = openingLessonCount + openingRemaining + sum(credits.count)
 * 잔여 회차 = 충전 회차 − 사용 회차  (도입 전 수업은 양쪽에 같이 더해지므로 잔여에는 영향 없음)
 */
export function computeCounts(
  student: CountStudent,
  logs: readonly LessonLog[],
  credits: readonly Credit[],
  deductRules: Settings['deductRules'],
): Counts {
  const mine = logs.filter((l) => l.studentId === student.id && !l.imported)
  const lessonCount = student.openingLessonCount + mine.filter(countsAsLesson).length
  const used = student.openingLessonCount + mine.filter((l) => isDeducted(l, deductRules)).length
  const charged =
    student.openingLessonCount +
    student.openingRemaining +
    credits.filter((c) => c.studentId === student.id).reduce((sum, c) => sum + c.count, 0)
  return { lessonCount, used, charged, remaining: charged - used }
}

/** 사용률 0~1 (충전 회차가 0 이하이면 0, 1을 넘지 않음) */
export function usageRate({ used, charged }: Pick<Counts, 'used' | 'charged'>): number {
  if (charged <= 0) return used > 0 ? 1 : 0
  return Math.min(1, Math.max(0, used / charged))
}

export interface NumberedLog {
  log: LessonLog
  /** n회차 — 수업 완료·보강 완료만. 취소·결석·이전 기록·회차 제외 기록은 null */
  number: number | null
  /** 화면 표기 — 직접 입력한 표기(예: "체험") 또는 "n회차", 없으면 null */
  label: string | null
}

/**
 * 회차 번호 매기기 (SPEC 5.2 내 기록): openingLessonCount 다음 번호부터,
 * 이관 기록이 아닌 수업 완료·보강 완료에만 날짜순으로 번호를 붙인다.
 * "회차 번호에서 제외"한 기록은 건너뛰고 센다. 표기(label)를 직접 입력한 기록도 번호는 차지한다.
 * 결과는 최신순.
 */
export function numberLogs(student: CountStudent, logs: readonly LessonLog[]): NumberedLog[] {
  const mine = logs.filter((l) => l.studentId === student.id)
  const asc = [...mine].sort(
    (a, b) => a.date.localeCompare(b.date) || (a.createdAt ?? '').localeCompare(b.createdAt ?? '') || a.id.localeCompare(b.id),
  )
  let n = student.openingLessonCount
  const numbered = asc.map((log) => {
    const number = !log.imported && countsAsLesson(log) ? ++n : null
    return { log, number, label: logLabel(log, number) }
  })
  return numbered.reverse()
}
