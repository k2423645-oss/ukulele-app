import { describe, expect, it } from 'vitest'
import { computeCounts, numberLogs, usageRate } from './counts'
import type { Credit, LessonLog, LogStatus, Settings } from './types'

const RULES: Settings['deductRules'] = {
  completed: true,
  same_day_cancel: true,
  advance_cancel: false,
  no_show: true,
  makeup_done: true,
}
const student = { id: 's_001', openingLessonCount: 12, openingRemaining: 5 }

let seq = 0
function log(status: LogStatus, date: string, extra: Partial<LessonLog> = {}): LessonLog {
  seq++
  return { id: `log_${seq}`, studentId: 's_001', sessionId: null, date, status, progress: '', comment: '', imported: false, ...extra }
}
const credit = (count: number, studentId = 's_001'): Credit => ({ id: `cr_${count}`, studentId, date: '2026-12-01', count, note: '' })

describe('computeCounts (SPEC 4.8)', () => {
  it('기록이 없으면 도입 전 이력만: 사용 = 도입 전 수업, 충전 = 도입 전 수업 + 도입 시 잔여', () => {
    expect(computeCounts(student, [], [], RULES)).toEqual({ lessonCount: 12, used: 12, charged: 17, remaining: 5 })
  })

  it('도입 전 수업이 0이면 사용 0, 충전 = 도입 시 잔여', () => {
    expect(computeCounts({ ...student, openingLessonCount: 0 }, [], [], RULES)).toEqual({
      lessonCount: 0,
      used: 0,
      charged: 5,
      remaining: 5,
    })
  })

  it('잔여는 도입 전 이력을 포함해도 바뀌지 않는다 (= 도입 시 잔여 + 충전 − 도입 후 차감)', () => {
    const logs = [log('completed', '2026-12-01'), log('same_day_cancel', '2026-12-02'), log('advance_cancel', '2026-12-03')]
    for (const opening of [0, 3, 12, 100]) {
      const r = computeCounts({ ...student, openingLessonCount: opening }, logs, [credit(10)], RULES)
      expect(r.remaining).toBe(5 + 10 - 2)
      expect(r.charged - r.used).toBe(r.remaining)
    }
  })

  it('상태별: 수업 횟수는 완료·보강만, 사용 회차는 차감 규칙대로', () => {
    const logs = [
      log('completed', '2026-12-01'),
      log('makeup_done', '2026-12-02'),
      log('same_day_cancel', '2026-12-03'),
      log('advance_cancel', '2026-12-04'),
      log('no_show', '2026-12-05'),
    ]
    expect(computeCounts(student, logs, [], RULES)).toEqual({ lessonCount: 14, used: 16, charged: 17, remaining: 1 })
  })

  it('이관(imported) 기록과 다른 학생 기록은 제외', () => {
    const logs = [log('completed', '2026-11-01', { imported: true }), log('completed', '2026-12-01', { studentId: 's_002' })]
    expect(computeCounts(student, logs, [], RULES)).toEqual({ lessonCount: 12, used: 12, charged: 17, remaining: 5 })
  })

  it('충전은 본인 것만 합산', () => {
    const r = computeCounts(student, [], [credit(10), credit(4, 's_002')], RULES)
    expect(r.charged).toBe(27)
    expect(r.remaining).toBe(15)
  })

  it('잔여는 음수 허용', () => {
    const logs = Array.from({ length: 7 }, (_, i) => log('completed', `2026-12-0${i + 1}`))
    expect(computeCounts(student, logs, [], RULES).remaining).toBe(-2)
  })

  it('차감 규칙을 바꾸면 즉시 재계산 (완료 기준 7: 당일 취소 OFF)', () => {
    const logs = [log('same_day_cancel', '2026-12-01'), log('completed', '2026-12-02')]
    expect(computeCounts(student, logs, [], RULES).remaining).toBe(3)
    expect(computeCounts(student, logs, [], { ...RULES, same_day_cancel: false }).remaining).toBe(4)
  })
})

describe('usageRate', () => {
  it('사용/충전 비율, 0~1 범위', () => {
    expect(usageRate({ used: 4, charged: 16 })).toBe(0.25)
    expect(usageRate({ used: 20, charged: 16 })).toBe(1)
    expect(usageRate({ used: 0, charged: 0 })).toBe(0)
    expect(usageRate({ used: 2, charged: 0 })).toBe(1)
  })
})

describe('numberLogs — 회차 번호', () => {
  it('openingLessonCount 다음부터 완료·보강만 번호, 결과는 최신순', () => {
    const logs = [
      log('completed', '2026-12-08'),
      log('same_day_cancel', '2026-12-01'),
      log('completed', '2026-11-24'),
      log('makeup_done', '2026-12-10'),
      log('completed', '2026-10-27', { imported: true }),
    ]
    const r = numberLogs(student, logs)
    expect(r.map((x) => [x.log.date, x.number])).toEqual([
      ['2026-12-10', 15],
      ['2026-12-08', 14],
      ['2026-12-01', null],
      ['2026-11-24', 13],
      ['2026-10-27', null],
    ])
  })

  it('같은 날 기록은 createdAt 순으로 번호', () => {
    const a = log('completed', '2026-12-01', { createdAt: '2026-12-01T18:00:00+09:00' })
    const b = log('completed', '2026-12-01', { createdAt: '2026-12-01T10:00:00+09:00' })
    const r = numberLogs({ ...student, openingLessonCount: 0 }, [a, b])
    expect(r.find((x) => x.log === b)!.number).toBe(1)
    expect(r.find((x) => x.log === a)!.number).toBe(2)
  })
})
