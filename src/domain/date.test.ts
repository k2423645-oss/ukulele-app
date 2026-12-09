import { describe, expect, it } from 'vitest'
import { formatKoreanDate, todaySeoul } from './date'

describe('날짜 (Asia/Seoul)', () => {
  it('UTC 15:00 은 서울 기준 다음 날', () => {
    expect(todaySeoul(new Date('2026-12-14T15:00:00Z'))).toBe('2026-12-15')
    expect(todaySeoul(new Date('2026-12-14T14:59:59Z'))).toBe('2026-12-14')
  })
  it('한국어 날짜 표기', () => {
    expect(formatKoreanDate('2026-12-15')).toBe('12월 15일 (화)')
  })
})
