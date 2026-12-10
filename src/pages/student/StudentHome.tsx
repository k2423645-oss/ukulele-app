import { Link } from 'react-router-dom'
import { useProfile } from '../../auth/AuthContext'
import { Card } from '../../components/Card'
import { SessionCard } from '../../components/SessionCard'
import { ErrorState, ProgressBar, SectionTitle, SkeletonCards, Stat } from '../../components/ui'
import { useStudentBootstrap } from '../../data/hooks'
import { formatKoreanDate, todaySeoul } from '../../domain/date'
import { useStudentDerived } from './useStudentData'

const more = 'min-h-11 flex items-center text-sm text-sub'

export default function StudentHome() {
  const q = useStudentBootstrap()
  const d = useStudentDerived(q.data)
  const profile = useProfile()

  return (
    <div>
      <div className="pb-4 pt-2">
        <p className="text-sm text-sub">{formatKoreanDate(todaySeoul())}</p>
        <h1 className="mt-1 text-2xl font-bold">{profile.name}님, 안녕하세요</h1>
        {q.data?.student.status === 'paused' && (
          <p className="mt-2 inline-block rounded-full bg-card px-3 py-1 text-xs font-medium text-sub">휴강 중이에요</p>
        )}
      </div>

      {q.isPending ? (
        <SkeletonCards count={3} />
      ) : q.isError || !d || !q.data ? (
        <ErrorState onRetry={() => q.refetch()} />
      ) : (
        <>
          <Card>
            <h2 className="sr-only">수강 현황</h2>
            <div className="grid grid-cols-2 gap-4">
              <Stat label="수업 횟수" value={d.counts.lessonCount} />
              <Stat label="잔여 회차" value={d.counts.remaining} danger={d.counts.remaining < 0} />
            </div>
            <div className="mt-5">
              <ProgressBar value={d.usage} label="회차 사용률" />
              <p className="mt-2 text-xs text-sub">
                충전 {d.counts.charged}회 중 {d.counts.used}회 사용
              </p>
            </div>
          </Card>

          <SectionTitle action={<Link to="/student/schedule" className={more}>전체 일정 ›</Link>}>다음 수업</SectionTitle>
          {d.upcoming[0] ? (
            <ul>
              <SessionCard session={d.upcoming[0]} groups={q.data.groups} showDate />
            </ul>
          ) : (
            <Card className="text-sm text-sub">예정된 수업이 없어요.</Card>
          )}

          <SectionTitle action={<Link to="/student/songs" className={more}>전체 보기 ›</Link>}>
            이번 주 {q.data.settings.labels.songs}
          </SectionTitle>
          {d.songs.thisWeek.length ? (
            <ul className="space-y-2">
              {d.songs.thisWeek.slice(0, 2).map((s) => (
                <li key={s.id}>
                  <Link to={`/student/songs/${s.id}`} className="flex items-center gap-3 rounded-card bg-card p-4">
                    <span aria-hidden className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-primary-soft text-lg">♪</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold">{s.title}</span>
                      <span className="block truncate text-sm text-sub">{s.artist || ' '}</span>
                    </span>
                    <span aria-hidden className="text-sub">›</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <Card className="text-sm text-sub">이번 주 {q.data.settings.labels.songs}이 아직 없어요.</Card>
          )}

          <SectionTitle action={<Link to="/student/records" className={more}>내 기록 ›</Link>}>최근 코멘트</SectionTitle>
          {d.latestComment ? (
            <Card>
              <p className="text-xs text-sub">{formatKoreanDate(d.latestComment.log.date)}</p>
              {firstLine(d.latestComment.log.progress) && (
                <p className="mt-1 truncate text-[15px] font-semibold">{firstLine(d.latestComment.log.progress)}</p>
              )}
              {d.latestComment.log.comment.trim() && (
                <p className="mt-1.5 line-clamp-3 whitespace-pre-wrap break-words text-sm leading-relaxed text-sub">{d.latestComment.log.comment.trim()}</p>
              )}
            </Card>
          ) : (
            <Card className="text-sm text-sub">아직 받은 코멘트가 없어요.</Card>
          )}
        </>
      )}
    </div>
  )
}

/** 수업 내용의 첫 줄 (빈 줄은 건너뜀) */
function firstLine(text: string) {
  return text.split('\n').map((l) => l.trim()).find(Boolean) ?? ''
}
