import { useRef } from 'react'
import { sessionBadge } from '../../../components/SessionCard'
import { Badge } from '../../../components/ui'
import type { AdminDerived } from '../../../data/adminHooks'
import { addMinutes, formatKoreanDate } from '../../../domain/date'
import type { Session } from '../../../domain/types'

/** 개인: 학생 이름 · 단체: 반 이름 (반 없으면 학생 이름들) */
export function sessionTitle(s: Session, d: AdminDerived): string {
  if (s.type === 'group' && s.groupId) return d.groups.get(s.groupId)?.name ?? '단체 수업'
  return s.studentIds.map(d.nameOf).join(', ')
}

/** 관리자 일정 카드: 시간 · 대상 · 잔여 · 상태 + 버튼 */
export function AdminSessionCard({
  s,
  d,
  showDate,
  selecting,
  selected,
  onToggleSelect,
  onLongPress,
  actions,
}: {
  s: Session
  d: AdminDerived
  showDate?: boolean
  selecting?: boolean
  selected?: boolean
  onToggleSelect?: () => void
  onLongPress?: () => void
  actions?: React.ReactNode
}) {
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const startPress = () => {
    if (!onLongPress || selecting) return
    timer.current = setTimeout(onLongPress, 550)
  }
  const cancelPress = () => clearTimeout(timer.current)
  const single = s.studentIds.length === 1 ? s.studentIds[0] : null
  const remaining = single ? d.counts.get(single)?.remaining : undefined
  // 개인 수업은 수업 기록 상태(사전 취소·결석 등)를, 단체는 일정 상태를 보여준다
  const myLog = single ? d.db.lessonLogs.find((l) => l.sessionId === s.id && l.studentId === single) : undefined

  return (
    <li
      className={`rounded-card bg-card p-4 ${selected ? 'ring-2 ring-primary' : ''}`}
      onPointerDown={startPress}
      onPointerUp={cancelPress}
      onPointerLeave={cancelPress}
      onPointerCancel={cancelPress}
      onContextMenu={(e) => onLongPress && e.preventDefault()}
    >
      <div className="flex items-center gap-3">
        {selecting && (
          <input
            type="checkbox"
            checked={!!selected}
            onChange={onToggleSelect}
            aria-label={`${formatKoreanDate(s.date)} ${s.start} ${sessionTitle(s, d)} 선택`}
            className="size-5 shrink-0 accent-primary"
          />
        )}
        <div className="w-12 shrink-0 text-center">
          <p className="font-bold">{s.start}</p>
          <p className="text-xs text-sub">~{addMinutes(s.start, s.durationMin)}</p>
        </div>
        <div className="min-w-0 flex-1">
          {showDate && <p className="text-xs text-sub">{formatKoreanDate(s.date)}</p>}
          <p className="truncate font-semibold">
            {s.type === 'group' && <span className="mr-1 text-xs font-medium text-brown">단체</span>}
            {sessionTitle(s, d)}
          </p>
          <p className="flex flex-wrap items-center gap-x-1.5 text-sm text-sub">
            {s.type === 'group' && s.groupId && <span>{s.studentIds.length}명</span>}
            {remaining !== undefined && <span className={remaining < 0 ? 'font-semibold text-primary' : ''}>잔여 {remaining}회</span>}
            {s.location && <span>· {s.location}</span>}
            {s.makeupOf && <span>· 보강</span>}
            {s.seriesId && <span aria-label="반복 일정">· 반복</span>}
          </p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          {sessionBadge(s, myLog)}
          {single && s.state === 'scheduled' && d.isLow(single) && <Badge tone="warn">회차 충전 필요</Badge>}
        </div>
      </div>
      {actions && !selecting && <div className="mt-3 flex gap-2">{actions}</div>}
    </li>
  )
}
