import { useRef } from 'react'
import { addMonths, monthGrid, type YearMonth } from '../domain/date'

const WEEK = ['일', '월', '화', '수', '목', '금', '토']

/**
 * 월 달력 — 수업 있는 날 점, 오늘 강조, 화살표·좌우 스와이프로 월 이동 (SPEC 5.2)
 */
export function MonthCalendar({
  month,
  onMonthChange,
  selected,
  onSelect,
  today,
  counts,
}: {
  month: YearMonth
  onMonthChange: (m: YearMonth) => void
  selected: string
  onSelect: (ymd: string) => void
  today: string
  counts: Map<string, number> // 날짜별 수업 수
}) {
  const touchX = useRef<number | null>(null)
  const go = (n: number) => onMonthChange(addMonths(month, n))

  return (
    <div
      onTouchStart={(e) => (touchX.current = e.touches[0].clientX)}
      onTouchEnd={(e) => {
        if (touchX.current === null) return
        const dx = e.changedTouches[0].clientX - touchX.current
        touchX.current = null
        if (Math.abs(dx) > 50) go(dx < 0 ? 1 : -1)
      }}
    >
      <div className="mb-3 flex items-center justify-between">
        <button type="button" aria-label="이전 달" onClick={() => go(-1)} className="flex size-11 items-center justify-center rounded-full text-xl text-sub active:bg-bg">
          ‹
        </button>
        <h2 className="text-[17px] font-bold" aria-live="polite">
          {month.year}년 {month.month}월
        </h2>
        <button type="button" aria-label="다음 달" onClick={() => go(1)} className="flex size-11 items-center justify-center rounded-full text-xl text-sub active:bg-bg">
          ›
        </button>
      </div>
      <div className="grid grid-cols-7 text-center text-xs text-sub" aria-hidden>
        {WEEK.map((w) => (
          <div key={w} className="pb-2">
            {w}
          </div>
        ))}
      </div>
      <div role="grid" aria-label={`${month.year}년 ${month.month}월`}>
        {monthGrid(month).map((week, i) => (
          <div role="row" key={i} className="grid grid-cols-7">
            {week.map((d, j) => {
              if (!d) return <div role="gridcell" key={j} />
              const n = counts.get(d) ?? 0
              const isSel = d === selected
              const isToday = d === today
              const day = Number(d.slice(8))
              return (
                <div role="gridcell" key={d} className="flex justify-center">
                  <button
                    type="button"
                    onClick={() => onSelect(d)}
                    aria-label={`${month.month}월 ${day}일${isToday ? ', 오늘' : ''}${n ? `, 수업 ${n}건` : ''}`}
                    aria-pressed={isSel}
                    className={`relative flex h-11 w-11 flex-col items-center justify-center rounded-full text-[15px] ${
                      isSel ? 'bg-primary font-bold text-white' : isToday ? 'bg-primary-soft font-bold text-primary' : ''
                    }`}
                  >
                    {day}
                    <span
                      aria-hidden
                      className={`absolute bottom-1 size-1.5 rounded-full ${n ? (isSel ? 'bg-white' : 'bg-primary') : 'bg-transparent'}`}
                    />
                  </button>
                </div>
              )
            })}
          </div>
        ))}
      </div>
    </div>
  )
}
