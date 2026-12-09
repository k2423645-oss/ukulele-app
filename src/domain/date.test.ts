import { describe, expect, it } from 'vitest'
import { addDays, addMinutes, addMonths, formatKoreanDate, monthGrid, nowSeoul, todaySeoul, weekStartMonday } from './date'

describe('날짜 (Asia/Seoul)', () => {
  it('UTC 15:00 은 서울 기준 다음 날', () => {
    expect(todaySeoul(new Date('2026-12-14T15:00:00Z'))).toBe('2026-12-15')
    expect(todaySeoul(new Date('2026-12-14T14:59:59Z'))).toBe('2026-12-14')
    expect(nowSeoul(new Date('2026-12-14T15:05:00Z'))).toEqual({ date: '2026-12-15', time: '00:05' })
  })
  it('한국어 날짜 표기', () => {
    expect(formatKoreanDate('2026-12-15')).toBe('12월 15일 (화)')
  })
  it('날짜·시간 더하기 (월·연도 경계)', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28')
    expect(addMinutes('16:00', 50)).toBe('16:50')
    expect(addMinutes('11:00', 90)).toBe('12:30')
    expect(addMonths({ year: 2026, month: 12 }, 1)).toEqual({ year: 2027, month: 1 })
    expect(addMonths({ year: 2026, month: 1 }, -1)).toEqual({ year: 2025, month: 12 })
  })
  it('주 시작(월요일)', () => {
    expect(weekStartMonday('2026-12-09')).toBe('2026-12-07')
    expect(weekStartMonday('2026-12-13')).toBe('2026-12-07') // 일요일은 앞 주
    expect(weekStartMonday('2026-12-14')).toBe('2026-12-14')
  })
  it('월 달력: 2026년 12월은 화요일 시작, 5주', () => {
    const g = monthGrid({ year: 2026, month: 12 })
    expect(g).toHaveLength(5)
    expect(g[0]).toEqual([null, null, '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05'])
    expect(g[4]).toEqual(['2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', null, null])
    expect(g.flat().filter(Boolean)).toHaveLength(31)
  })
  it('월 달력: 2026년 2월(일요일 시작, 28일) 4주', () => {
    expect(monthGrid({ year: 2026, month: 2 })).toHaveLength(4)
  })
})
