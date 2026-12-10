import { Card } from '../../components/Card'
import { RichText } from '../../components/RichText'
import { logBadge } from '../../components/SessionCard'
import { Badge, EmptyState, ErrorState, ProgressBar, SectionTitle, SkeletonCards, Stat } from '../../components/ui'
import { useStudentBootstrap } from '../../data/hooks'
import type { NumberedLog } from '../../domain/counts'
import { formatDotDate, formatKoreanDate } from '../../domain/date'
import { useStudentDerived } from './useStudentData'

/**
 * 회차 1건: 수업 내용(줄바꿈·링크 그대로) + 그 아래 코멘트(작게, 접지 않음).
 * 가장 최근 회차는 모두 펼치고, 지난 회차는 수업 내용을 4줄까지만 보이고 "더보기".
 */
function LogItem({ item, latest }: { item: NumberedLog; latest: boolean }) {
  const { log, number } = item
  const comment = log.comment.trim()
  const progress = log.progress.trim()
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
      {progress && (
        <div className="mt-2" aria-label="수업 내용">
          <RichText text={progress} clampLines={latest ? undefined : 4} className="text-[15px] leading-relaxed" />
        </div>
      )}
      {comment && (
        <div className="mt-2 rounded-xl bg-bg px-3 py-2" aria-label="코멘트">
          <p className="mb-0.5 text-xs font-semibold text-brown">코멘트</p>
          <RichText text={comment} className="text-sm leading-relaxed text-sub" />
        </div>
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
            {d.numbered.map((item, i) => (
              <LogItem key={item.log.id} item={item} latest={i === 0} />
            ))}
          </ul>
        </Card>
      ) : (
        <EmptyState>아직 수업 기록이 없어요.</EmptyState>
      )}
    </div>
  )
}
