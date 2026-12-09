// 날짜 계산은 Asia/Seoul 고정 (SPEC 9장). 날짜는 'YYYY-MM-DD' 문자열로 다룬다(사전순 = 시간순).
export const TZ = 'Asia/Seoul'

/** 서울 기준 오늘 날짜 YYYY-MM-DD */
export function todaySeoul(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
}

/** 서울 기준 현재 날짜·시각 { date: 'YYYY-MM-DD', time: 'HH:mm' } */
export function nowSeoul(now: Date = new Date()): { date: string; time: string } {
  const time = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(now)
  return { date: todaySeoul(now), time }
}

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토']

function toUTC(ymd: string): Date {
  const [y, m, d] = ymd.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d))
}
function fromUTC(d: Date): string {
  return d.toISOString().slice(0, 10)
}

/** 0=일 … 6=토 */
export function weekdayOf(ymd: string): number {
  return toUTC(ymd).getUTCDay()
}

export function addDays(ymd: string, n: number): string {
  const d = toUTC(ymd)
  d.setUTCDate(d.getUTCDate() + n)
  return fromUTC(d)
}

/** 그 날짜가 속한 주의 월요일 (레슨곡 주 단위: 월~일) */
export function weekStartMonday(ymd: string): string {
  return addDays(ymd, -((weekdayOf(ymd) + 6) % 7))
}

/** 'YYYY-MM-DD' → "12월 15일 (화)" */
export function formatKoreanDate(ymd: string): string {
  const [, m, d] = ymd.split('-').map(Number)
  return `${m}월 ${d}일 (${WEEKDAYS[weekdayOf(ymd)]})`
}

/** 'YYYY-MM-DD' → "2026. 3. 2." */
export function formatDotDate(ymd: string): string {
  const [y, m, d] = ymd.split('-').map(Number)
  return `${y}. ${m}. ${d}.`
}

/** '16:00' + 50 → '16:50' */
export function addMinutes(hm: string, min: number): string {
  const [h, m] = hm.split(':').map(Number)
  const t = (h * 60 + m + min) % (24 * 60)
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`
}

export interface YearMonth {
  year: number
  month: number // 1~12
}

export function ymOf(ymd: string): YearMonth {
  const [year, month] = ymd.split('-').map(Number)
  return { year, month }
}

export function addMonths({ year, month }: YearMonth, n: number): YearMonth {
  const idx = year * 12 + (month - 1) + n
  return { year: Math.floor(idx / 12), month: (idx % 12) + 1 }
}

/**
 * 월 달력 칸 (일요일 시작). 각 주는 7칸, 해당 월이 아닌 칸은 null.
 * 주 수는 4~6주로 월에 따라 다르다.
 */
export function monthGrid({ year, month }: YearMonth): (string | null)[][] {
  const first = `${year}-${String(month).padStart(2, '0')}-01`
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate()
  const cells: (string | null)[] = Array(weekdayOf(first)).fill(null)
  for (let d = 0; d < days; d++) cells.push(addDays(first, d))
  while (cells.length % 7) cells.push(null)
  const weeks: (string | null)[][] = []
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7))
  return weeks
}
