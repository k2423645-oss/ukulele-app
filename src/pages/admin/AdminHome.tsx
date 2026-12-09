import { Card } from '../../components/Card'
import { Fab } from '../../components/Fab'
import { btn } from '../../components/Sheet'
import { ErrorState, SectionTitle, SkeletonCards } from '../../components/ui'
import { api } from '../../data'
import { useAdminAction, useAdminData, useAdminDerived } from '../../data/adminHooks'
import { formatKoreanDate, todaySeoul } from '../../domain/date'
import { monthStats, todaysLessons, unprocessedSessions } from '../../domain/stats'
import type { Session } from '../../domain/types'
import { AdminSessionCard } from './schedule/sessionUi'
import { useScheduleSheets } from './schedule/useScheduleSheets'

export default function AdminHome() {
  const q = useAdminData()
  const d = useAdminDerived(q.data)
  const run = useAdminAction()
  const sheets = useScheduleSheets(d)

  const header = (
    <div className="pb-4 pt-2">
      <p className="text-sm text-sub">{formatKoreanDate(todaySeoul())}</p>
      <h1 className="mt-1 text-2xl font-bold">선생님, 안녕하세요</h1>
    </div>
  )
  if (q.isPending) return (<div>{header}<SkeletonCards count={3} /></div>)
  if (q.isError || !d) return (<div>{header}<ErrorState onRetry={() => q.refetch()} /></div>)

  const stats = monthStats(d.db, d.today)
  const today = todaysLessons(d.db.sessions, d.today)
  const pending = unprocessedSessions(d.db.sessions, d.now).filter((s) => s.date < d.today || !today.list.includes(s))
  const month = Number(d.today.slice(5, 7))

  // 개인 수업은 바로 "수업 완료", 단체는 시트에서 학생별로
  const complete = (s: Session) =>
    s.studentIds.length === 1
      ? run(
          (t) => api.saveAttendance(t, s.id, [{ studentId: s.studentIds[0], status: 'completed', progress: '', comment: '', privateNote: '' }]),
          '수업 완료로 처리했어요',
        )
      : sheets.attend(s)

  const actions = (s: Session) =>
    s.state === 'scheduled' ? (
      <>
        <button type="button" className={`${btn.smallPrimary} flex-1`} onClick={() => complete(s)}>
          완료
        </button>
        <button type="button" className={`${btn.small} flex-1`} onClick={() => sheets.attend(s)}>
          수업 처리
        </button>
      </>
    ) : (
      <button type="button" className={`${btn.small} flex-1`} onClick={() => sheets.attend(s)}>
        처리 수정
      </button>
    )

  return (
    <div>
      {header}
      <div className="lg:grid lg:grid-cols-2 lg:items-start lg:gap-6">
      <div>
      <Card>
        <h2 className="text-[15px] font-bold">{month}월 현황</h2>
        <dl className="mt-3 grid grid-cols-4 gap-2 text-center">
          {[
            ['신규 등록', stats.newStudents],
            ['레슨 회원', stats.activeStudents],
            ['레슨 완료', stats.completed],
            ['취소', stats.cancelled],
          ].map(([label, n]) => (
            <div key={label} className="rounded-2xl bg-bg py-3">
              <dt className="text-xs text-sub">{label}</dt>
              <dd className="mt-1 text-xl font-bold">{n}</dd>
            </div>
          ))}
        </dl>
      </Card>

      {pending.length > 0 && (
        <>
          <SectionTitle>
            <span className="text-warn">처리하지 않은 수업 {pending.length}건</span>
          </SectionTitle>
          <ul className="space-y-2" aria-label="처리하지 않은 수업">
            {pending.slice(0, 5).map((s) => (
              <AdminSessionCard key={s.id} s={s} d={d} showDate actions={actions(s)} />
            ))}
          </ul>
          {pending.length > 5 && <p className="mt-2 px-1 text-xs text-sub">외 {pending.length - 5}건은 일정 탭에서 처리할 수 있어요.</p>}
        </>
      )}

      </div>

      <div className="mt-6 lg:mt-0">
      <SectionTitle>
        오늘의 레슨{' '}
        <span className="text-sub">
          {today.processed}/{today.list.length} 완료
        </span>
      </SectionTitle>
      {today.list.length ? (
        <ul className="space-y-2" aria-label="오늘의 레슨">
          {today.list.map((s) => (
            <AdminSessionCard key={s.id} s={s} d={d} actions={actions(s)} />
          ))}
        </ul>
      ) : (
        <Card className="text-sm text-sub">오늘은 수업이 없어요.</Card>
      )}
      </div>
      </div>

      <Fab label="일정 추가" onClick={() => sheets.add({ date: d.today })} />
      {sheets.element}
    </div>
  )
}
