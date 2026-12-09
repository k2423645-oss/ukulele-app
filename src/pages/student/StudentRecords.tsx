import { useState } from 'react'
import { Card } from '../../components/Card'
import { logBadge } from '../../components/SessionCard'
import { Badge, EmptyState, ErrorState, ProgressBar, SectionTitle, SkeletonCards, Stat } from '../../components/ui'
import { useStudentBootstrap } from '../../data/hooks'
import type { NumberedLog } from '../../domain/counts'
import { formatDotDate, formatKoreanDate } from '../../domain/date'
import { useStudentDerived } from './useStudentData'

function LogItem({ item }: { item: NumberedLog }) {
  const [open, setOpen] = useState(false)
  const { log, number } = item
  const hasComment = !!log.comment.trim()
  return (
    <li className="py-4 first:pt-0 last:pb-0">
      <div className="flex items-center gap-2">
        {number !== null && <span className="font-bold">{number}회차</span>}
        <span className={number !== null ? 'text-sm text-sub' : 'font-semibold'}>{formatKoreanDate(log.date)}</span>
        <span className="ml-auto flex gap-1">
          {log.imported && <Badge tone="neutral">이전 기록</Badge>}
          {logBadge(log.status)}
        </span>
      </div>
      {log.progress && <p className="mt-1 text-[15px]">{log.progress}</p>}
      {hasComment && (
        <>
          <button
            type="button"
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
            className="mt-1 flex min-h-11 items-center gap-1 text-sm font-medium text-brown"
          >
            {open ? '코멘트 접기' : '코멘트 보기'}
            <svg aria-hidden viewBox="0 0 24 24" className={`size-4 transition-transform ${open ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round">
              <path d="m6 9 6 6 6-6" />
            </svg>
          </button>
          {open && <p className="whitespace-pre-line rounded-2xl bg-bg p-3 text-[15px] leading-relaxed">{log.comment}</p>}
        </>
      )}
    </li>
  )
}

export function StudentRecords() {
  const q = useStudentBootstrap()
  const d = useStudentDerived(q.data)
  if (q.isPending) return <SkeletonCards count={2} />
  if (q.isError || !d || !q.data) return <ErrorState onRetry={() => q.refetch()} />

  return (
    <div>
      <h1 className="sr-only">내 기록</h1>
      <Card>
        <div className="flex items-baseline justify-between">
          <h2 className="text-[17px] font-bold">수강 현황</h2>
          <p className="text-sm text-sub">등록일 {formatDotDate(q.data.student.registeredAt)}</p>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-4">
          <Stat label="수업 횟수" value={d.counts.lessonCount} />
          <Stat label="잔여 회차" value={d.counts.remaining} danger={d.counts.remaining < 0} />
        </div>
        <div className="mt-5">
          <div className="mb-2 flex justify-between text-xs text-sub">
            <span>사용률</span>
            <span>
              {d.counts.used} / {d.counts.charged}회 · {Math.round(d.usage * 100)}%
            </span>
          </div>
          <ProgressBar value={d.usage} label="회차 사용률" />
        </div>
      </Card>

      <SectionTitle>회차 기록</SectionTitle>
      {d.numbered.length ? (
        <Card>
          <ul className="divide-y divide-black/5" aria-label="회차 기록">
            {d.numbered.map((item) => (
              <LogItem key={item.log.id} item={item} />
            ))}
          </ul>
        </Card>
      ) : (
        <EmptyState>아직 수업 기록이 없어요.</EmptyState>
      )}
    </div>
  )
}
