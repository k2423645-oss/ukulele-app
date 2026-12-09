import { useRef } from 'react'
import type { AdminDerived } from '../../../data/adminHooks'
import { addMonths, monthGrid, type YearMonth } from '../../../domain/date'
import { studentColor } from '../../../domain/stats'
import type { Session } from '../../../domain/types'

const WEEK = ['일', '월', '화', '수', '목', '금', '토']
const MAX_CHIPS = 3

/** 관리자 월 달력: 날짜 칸에 학생 이름 칩(학생별 색, 3개 넘으면 +n) */
export function AdminCalendar({
  d,
  month,
  onMonthChange,
  selected,
  onSelect,
  byDate,
}: {
  d: AdminDerived
  month: YearMonth
  onMonthChange: (m: YearMonth) => void
  selected: string
  onSelect: (ymd: string) => void
  byDate: Map<string, Session[]>
}) {
  const touchX = useRef<number | null>(null)
  const go = (n: number) => onMonthChange(addMonths(month, n))

  const chipsOf = (list: Session[]) =>
    list.map((s) => {
      if (s.type === 'group' && s.groupId) return { key: s.id, label: d.groups.get(s.groupId)?.name ?? '단체', color: '#561415', cancelled: s.state === 'cancelled' }
      const st = d.students.get(s.studentIds[0])
      const label = s.studentIds.length > 1 ? `${d.nameOf(s.studentIds[0])} 외` : (st?.name ?? '?')
      return { key: s.id, label, color: st ? studentColor(st) : '#8B95A1', cancelled: s.state === 'cancelled' }
    })

  return (
    <div
      onTouchStart={(e) => (touchX.current = e.touches[0].clientX)}
      onTouchEnd={(e) => {
        if (touchX.current === null) return
        const dx = e.changedTouches[0].clientX - touchX.current
        touchX.current = null
        if (Math.abs(dx) > 60) go(dx < 0 ? 1 : -1)
      }}
    >
      <div className="mb-2 flex items-center justify-between">
        <button type="button" aria-label="이전 달" onClick={() => go(-1)} className="flex size-11 items-center justify-center rounded-full text-xl text-sub">
          ‹
        </button>
        <h2 className="text-[17px] font-bold" aria-live="polite">
          {month.year}년 {month.month}월
        </h2>
        <button type="button" aria-label="다음 달" onClick={() => go(1)} className="flex size-11 items-center justify-center rounded-full text-xl text-sub">
          ›
        </button>
      </div>
      <div className="grid grid-cols-7 text-center text-xs text-sub" aria-hidden>
        {WEEK.map((w) => (
          <div key={w} className="pb-1.5">
            {w}
          </div>
        ))}
      </div>
      <div role="grid" aria-label={`${month.year}년 ${month.month}월`} className="border-t border-black/5">
        {monthGrid(month).map((week, i) => (
          <div role="row" key={i} className="grid grid-cols-7 border-b border-black/5">
            {week.map((ymd, j) => {
              if (!ymd) return <div role="gridcell" key={j} className="min-h-[68px]" />
              const list = byDate.get(ymd) ?? []
              const chips = chipsOf(list)
              const day = Number(ymd.slice(8))
              const isSel = ymd === selected
              const isToday = ymd === d.today
              return (
                <div role="gridcell" key={ymd}>
                  <button
                    type="button"
                    onClick={() => onSelect(ymd)}
                    aria-pressed={isSel}
                    aria-label={`${month.month}월 ${day}일${isToday ? ', 오늘' : ''}${list.length ? `, 수업 ${list.length}건` : ''}`}
                    className={`flex min-h-[68px] w-full flex-col items-stretch gap-0.5 px-0.5 pb-1 pt-1 text-left ${isSel ? 'bg-primary-soft' : ''}`}
                  >
                    <span
                      className={`mx-auto flex size-6 items-center justify-center rounded-full text-[13px] ${
                        isToday ? 'bg-primary font-bold text-white' : isSel ? 'font-bold text-primary' : ''
                      }`}
                    >
                      {day}
                    </span>
                    {chips.slice(0, MAX_CHIPS).map((c) => (
                      <span
                        key={c.key}
                        aria-hidden
                        className={`truncate rounded px-0.5 text-[10px] font-medium leading-[15px] text-white ${c.cancelled ? 'line-through opacity-40' : ''}`}
                        style={{ background: c.color }}
                      >
                        {c.label}
                      </span>
                    ))}
                    {chips.length > MAX_CHIPS && (
                      <span aria-hidden className="text-center text-[10px] font-semibold text-sub">
                        +{chips.length - MAX_CHIPS}
                      </span>
                    )}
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
