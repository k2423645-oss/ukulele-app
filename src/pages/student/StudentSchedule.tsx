import { useMemo, useState } from 'react'
import { Card } from '../../components/Card'
import { MonthCalendar } from '../../components/MonthCalendar'
import { SessionCard } from '../../components/SessionCard'
import { EmptyState, ErrorState, SectionTitle, SkeletonCards } from '../../components/ui'
import { useStudentBootstrap } from '../../data/hooks'
import { todaySeoul, ymOf } from '../../domain/date'
import { useStudentDerived } from './useStudentData'

export default function StudentSchedule() {
  const q = useStudentBootstrap()
  const d = useStudentDerived(q.data)
  const [selected, setSelected] = useState(todaySeoul)
  const [month, setMonth] = useState(() => ymOf(todaySeoul()))

  const counts = useMemo(() => {
    const m = new Map<string, number>()
    for (const s of q.data?.sessions ?? []) m.set(s.date, (m.get(s.date) ?? 0) + 1)
    return m
  }, [q.data])

  if (q.isPending) return <SkeletonCards count={2} />
  if (q.isError || !d || !q.data) return <ErrorState onRetry={() => q.refetch()} />

  const ofDay = d.sessionsSorted.filter((s) => s.date === selected)

  return (
    <div>
      <h1 className="sr-only">일정</h1>
      <Card className="px-3">
        <MonthCalendar
          month={month}
          onMonthChange={setMonth}
          selected={selected}
          onSelect={setSelected}
          today={d.today}
          counts={counts}
        />
      </Card>

      {/* 수업이 있는 날(점 있는 날)을 눌렀을 때만 그날 수업 카드. 빈 날은 아무것도 안 보임 (날짜 제목도 없음) */}
      {ofDay.length > 0 && (
        <ul className="mt-3 space-y-2" aria-label="선택한 날 수업">
          {ofDay.map((s) => (
            <SessionCard key={s.id} session={s} groups={q.data.groups} myLog={d.logBySession.get(s.id)} />
          ))}
        </ul>
      )}

      <SectionTitle>다가오는 수업</SectionTitle>
      {d.upcoming.length ? (
        <ul className="space-y-2" aria-label="다가오는 수업">
          {d.upcoming.slice(0, 3).map((s) => (
            <SessionCard key={s.id} session={s} groups={q.data.groups} showDate />
          ))}
        </ul>
      ) : (
        <EmptyState>예정된 수업이 없어요.</EmptyState>
      )}
    </div>
  )
}
