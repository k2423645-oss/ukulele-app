import { LOG_STATUS_LABEL } from '../domain/counts'
import { addMinutes, formatKoreanDate } from '../domain/date'
import type { GroupView, LessonLog, LogStatus, Session } from '../domain/types'
import { Badge, type Tone } from './ui'

const LOG_TONE: Record<LogStatus, Tone> = {
  completed: 'done',
  makeup_done: 'done',
  same_day_cancel: 'cancelled',
  advance_cancel: 'cancelled',
  no_show: 'cancelled',
}

export function logBadge(status: LogStatus) {
  return <Badge tone={LOG_TONE[status]}>{LOG_STATUS_LABEL[status]}</Badge>
}

/** 일정 상태 배지. 본인 수업기록이 있으면 그 상태(예: 결석)를 우선 표시 */
export function sessionBadge(session: Session, myLog?: LessonLog) {
  if (myLog) return logBadge(myLog.status)
  if (session.state === 'done') return <Badge tone="done">완료</Badge>
  if (session.state === 'cancelled') return <Badge tone="cancelled">취소</Badge>
  return <Badge tone="scheduled">예정</Badge>
}

export function sessionTitle(session: Session, groups: GroupView[]) {
  if (session.type === 'group') return groups.find((g) => g.id === session.groupId)?.name ?? '단체 수업'
  return '개인 수업'
}

export function SessionCard({
  session,
  groups,
  myLog,
  showDate = false,
}: {
  session: Session
  groups: GroupView[]
  myLog?: LessonLog
  showDate?: boolean
}) {
  return (
    <li className="flex items-center gap-4 rounded-card bg-card p-4">
      <div className="w-14 shrink-0 text-center">
        <p className="text-[17px] font-bold">{session.start}</p>
        <p className="text-xs text-sub">~{addMinutes(session.start, session.durationMin)}</p>
      </div>
      <div className="min-w-0 flex-1">
        {showDate && <p className="text-xs text-sub">{formatKoreanDate(session.date)}</p>}
        <p className="truncate font-semibold">
          {session.type === 'group' && <span className="mr-1 text-xs font-medium text-brown">단체</span>}
          {sessionTitle(session, groups)}
        </p>
        <p className="truncate text-sm text-sub">
          {session.durationMin}분{session.location ? ` · ${session.location}` : ''}
        </p>
      </div>
      {sessionBadge(session, myLog)}
    </li>
  )
}
