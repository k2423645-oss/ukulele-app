import { useState } from 'react'
import { Card } from '../../components/Card'
import { Fab } from '../../components/Fab'
import { btn, Sheet } from '../../components/Sheet'
import { useIsDesktop } from '../../components/useMediaQuery'
import { ErrorState, SectionTitle, SkeletonCards } from '../../components/ui'
import { api } from '../../data'
import { Link } from 'react-router-dom'
import { useAdminAction, useAdminData, useAdminDerived, useCanWrite } from '../../data/adminHooks'
import { addMonths, formatKoreanDate, todaySeoul, ymOf, type YearMonth } from '../../domain/date'
import { monthCounts, monthReport, todaysLessons, unprocessedSessions, type MonthKind } from '../../domain/stats'
import type { Session } from '../../domain/types'
import { MONTH_KIND, MonthDetail } from './home/MonthDetail'
import { AdminSessionCard } from './schedule/sessionUi'
import { useScheduleSheets } from './schedule/useScheduleSheets'

export default function AdminHome() {
  const q = useAdminData()
  const d = useAdminDerived(q.data)
  const run = useAdminAction()
  const sheets = useScheduleSheets(d)
  const isDesktop = useIsDesktop()
  const canWrite = useCanWrite()
  const [month, setMonth] = useState<YearMonth>(() => ymOf(todaySeoul()))
  const [open, setOpen] = useState<MonthKind | null>(null)

  const header = (
    <div className="pb-4 pt-2">
      <p className="text-sm text-sub">{formatKoreanDate(todaySeoul())}</p>
      <h1 className="mt-1 text-2xl font-bold">선생님, 안녕하세요</h1>
    </div>
  )
  if (q.isPending) return (<div>{header}<SkeletonCards count={3} /></div>)
  if (q.isError || !d) return (<div>{header}<ErrorState onRetry={() => q.refetch()} /></div>)

  const today = todaysLessons(d.db.sessions, d.today)
  const pending = unprocessedSessions(d.db.sessions, d.now).filter((s) => s.date < d.today || !today.list.includes(s))
  // 월간 현황: 숫자와 목록이 같은 계산(monthReport)에서 나온다
  const ym = `${month.year}-${String(month.month).padStart(2, '0')}`
  const report = monthReport(d.db, ym)
  const counts = monthCounts(report)
  const thisYear = Number(d.today.slice(0, 4))
  const monthLabel = month.year === thisYear ? `${month.month}월` : `${month.year}년 ${month.month}월`
  const isThisMonth = ym === d.today.slice(0, 7)
  const monthWord = isThisMonth ? '이번 달' : monthLabel
  const detailTitle = open ? `${monthLabel} ${MONTH_KIND[open].label} ${counts[open]}${MONTH_KIND[open].unit}` : ''
  const detail = open && <MonthDetail kind={open} report={report} monthWord={monthWord} />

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
      {canWrite.data === false && (
        <Card className="mb-4 bg-warn/10">
          <p role="status" className="text-sm leading-relaxed">
            <strong>이 기기는 읽기 전용이에요.</strong> 볼 수는 있지만 저장은 안 돼요.{' '}
            <Link to="/admin/settings" className="font-semibold text-brown underline underline-offset-4">
              설정에서 토큰 등록하기
            </Link>
          </p>
        </Card>
      )}
      <div className="lg:grid lg:grid-cols-2 lg:items-start lg:gap-6">
      <div>
      <Card>
        <div className="-mx-2 -mt-2 flex items-center justify-between">
          <button type="button" aria-label="이전 달 현황" onClick={() => setMonth((m) => addMonths(m, -1))} className="flex size-11 items-center justify-center rounded-full text-xl text-sub">
            ‹
          </button>
          <h2 className="text-[15px] font-bold" aria-live="polite">
            {monthLabel} 현황
          </h2>
          <button type="button" aria-label="다음 달 현황" onClick={() => setMonth((m) => addMonths(m, 1))} className="flex size-11 items-center justify-center rounded-full text-xl text-sub">
            ›
          </button>
        </div>
        <div className="mt-2 grid grid-cols-4 gap-2 text-center" role="group" aria-label={`${monthLabel} 현황`}>
          {(Object.keys(MONTH_KIND) as MonthKind[]).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => setOpen(k)}
              aria-pressed={isDesktop ? open === k : undefined}
              aria-haspopup={isDesktop ? undefined : 'dialog'}
              className={`rounded-2xl py-3 active:brightness-95 ${open === k && isDesktop ? 'bg-primary-soft ring-2 ring-primary' : 'bg-bg'}`}
            >
              <span className="block text-xs text-sub">{MONTH_KIND[k].label}</span>
              <span className="mt-1 block text-xl font-bold">{counts[k]}</span>
            </button>
          ))}
        </div>
        <p className="mt-2 text-center text-xs text-sub">숫자를 누르면 목록을 볼 수 있어요.</p>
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
      {isDesktop && open ? (
        // PC: 오른쪽 칸에 월간 현황 상세 (닫으면 오늘의 레슨)
        <Card>
          <div className="-mr-2 -mt-2 mb-1 flex items-center justify-between">
            <h2 className="text-lg font-bold">{detailTitle}</h2>
            <button type="button" onClick={() => setOpen(null)} aria-label="목록 닫기" className="flex size-11 items-center justify-center text-2xl text-sub">
              ×
            </button>
          </div>
          {detail}
        </Card>
      ) : (
      <>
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
      </>
      )}
      </div>
      </div>

      {/* 휴대폰: 아래에서 올라오는 시트 */}
      <Sheet open={!isDesktop && !!open} onClose={() => setOpen(null)} title={detailTitle}>
        {detail}
      </Sheet>

      <Fab label="일정 추가" onClick={() => sheets.add({ date: d.today })} />
      {sheets.element}
    </div>
  )
}
