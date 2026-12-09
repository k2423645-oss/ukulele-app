// 날짜 계산은 Asia/Seoul 고정 (SPEC 9장)
export const TZ = 'Asia/Seoul'

/** 서울 기준 오늘 날짜 YYYY-MM-DD */
export function todaySeoul(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
}

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토']

/** 'YYYY-MM-DD' → "12월 15일 (화)" */
export function formatKoreanDate(ymd: string): string {
  const [y, m, d] = ymd.split('-').map(Number)
  const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay()
  return `${m}월 ${d}일 (${WEEKDAYS[wd]})`
}
