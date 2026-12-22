import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Card } from '../../../components/Card'
import { CommentBox, NotesDivider, PrivateNoteBox } from '../../../components/LogNotes'
import { logBadge } from '../../../components/SessionCard'
import { btn, ConfirmSheet } from '../../../components/Sheet'
import { Badge, EmptyState, ErrorState, ProgressBar, SectionTitle, SkeletonCards, Stat } from '../../../components/ui'
import { api } from '../../../data'
import { useAdminAction, useAdminData, useAdminDerived } from '../../../data/adminHooks'
import { numberLogs, usageRate } from '../../../domain/counts'
import { formatDotDate, formatKoreanDate } from '../../../domain/date'
import type { Credit, LessonLog } from '../../../domain/types'
import { STATUS_TONE } from './AdminStudents'
import { CreditSheet, DeleteStudentSheet, LogSheet, ResetPinSheet, STATUS_LABEL, StudentFormSheet } from './StudentSheets'

type Open = null | 'edit' | 'pin' | 'delete' | 'credit' | { log: LessonLog | null } | { credit: Credit }

export default function AdminStudentDetail() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const q = useAdminData()
  const d = useAdminDerived(q.data)
  const run = useAdminAction()
  const [open, setOpen] = useState<Open>(null)
  const [busy, setBusy] = useState(false)
  const [showPin, setShowPin] = useState(false)
  const close = () => setOpen(null)

  const back = (
    <Link to="/admin/students" className="mb-2 inline-flex min-h-11 items-center text-sm text-sub lg:hidden">
      ‹ 학생
    </Link>
  )
  if (q.isPending) return <SkeletonCards count={3} />
  if (q.isError || !d) return <ErrorState onRetry={() => q.refetch()} />
  const s = d.students.get(id)
  if (!s)
    return (
      <div>
        {back}
        <EmptyState>학생을 찾을 수 없어요.</EmptyState>
      </div>
    )

  const c = d.counts.get(s.id)!
  const logs = numberLogs(s, d.db.lessonLogs)
  const credits = d.db.credits.filter((x) => x.studentId === s.id).sort((a, b) => b.date.localeCompare(a.date))
  const groups = d.db.groups.filter((g) => g.studentIds.includes(s.id))

  const deleteCredit = async (cr: Credit) => {
    setBusy(true)
    const r = await run((t) => api.deleteCredit(t, cr.id), '삭제했어요')
    setBusy(false)
    if (r.ok) close()
  }

  return (
    <div>
      {back}
      <Card>
        <div className="flex items-center gap-2">
          <h1 className="text-[22px] font-bold">{s.name}</h1>
          <Badge tone={STATUS_TONE[s.status]}>{STATUS_LABEL[s.status]}</Badge>
          {s.status !== 'ended' && d.isLow(s.id) && <Badge tone="warn">회차 충전 필요</Badge>}
        </div>
        <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
          <dt className="text-sub">아이디</dt>
          <dd>{s.loginId}</dd>
          {s.gender && (
            <>
              <dt className="text-sub">성별</dt>
              <dd>{s.gender}</dd>
            </>
          )}
          <dt className="text-sub">등록일</dt>
          <dd>{formatDotDate(s.registeredAt)}</dd>
          <dt className="text-sub">연락처</dt>
          <dd>{s.phone || '—'}</dd>
          <dt className="text-sub">보호자</dt>
          <dd>{s.guardianPhone || '—'}</dd>
          <dt className="text-sub">비밀번호</dt>
          <dd>
            {showPin ? (s.pin ?? '없음') : '••••'}{' '}
            <button type="button" onClick={() => setShowPin((v) => !v)} className="ml-1 text-xs font-medium text-brown underline underline-offset-2">
              {showPin ? '숨기기' : '보기'}
            </button>
          </dd>
          {groups.length > 0 && (
            <>
              <dt className="text-sub">단체반</dt>
              <dd>{groups.map((g) => g.name).join(', ')}</dd>
            </>
          )}
          {s.memo && (
            <>
              <dt className="text-sub">메모</dt>
              <dd className="whitespace-pre-line">{s.memo}</dd>
            </>
          )}
        </dl>
        <div className="mt-4 grid grid-cols-3 gap-2">
          <button type="button" className={btn.small} onClick={() => setOpen('edit')}>
            정보 수정
          </button>
          <button type="button" className={btn.small} onClick={() => setOpen('pin')}>
            비밀번호
          </button>
          <button type="button" className={btn.small} onClick={() => setOpen('delete')}>
            삭제
          </button>
        </div>
      </Card>

      <SectionTitle>수강 현황</SectionTitle>
      <Card>
        <div className="grid grid-cols-2 gap-4">
          <Stat label="수업 횟수" value={c.lessonCount} />
          <Stat label="잔여 회차" value={c.remaining} danger={c.remaining < 0} />
        </div>
        <div className="mt-4">
          <div className="mb-2 flex justify-between text-xs text-sub">
            <span>충전 {c.charged}회 · 사용 {c.used}회</span>
            <span>{Math.round(usageRate(c) * 100)}%</span>
          </div>
          <ProgressBar value={usageRate(c)} label="회차 사용률" />
        </div>
      </Card>

      <SectionTitle
        action={
          <button type="button" className={btn.smallPrimary} onClick={() => setOpen('credit')}>
            + 충전
          </button>
        }
      >
        회차 충전
      </SectionTitle>
      <Card>
        <ul className="divide-y divide-black/5 text-sm" aria-label="충전 내역">
          <li className="flex justify-between py-2 first:pt-0 text-sub">
            <span>앱 도입 시점 잔여</span>
            <span>{s.openingRemaining}회</span>
          </li>
          {credits.map((cr) => (
            <li key={cr.id} className="flex items-center gap-2 py-2 last:pb-0">
              <span className="text-sub">{formatDotDate(cr.date)}</span>
              <span className="min-w-0 flex-1 truncate">{cr.note}</span>
              <strong>{cr.count > 0 ? `+${cr.count}` : cr.count}회</strong>
              <button type="button" onClick={() => setOpen({ credit: cr })} aria-label={`${formatDotDate(cr.date)} 충전 삭제`} className="flex size-9 items-center justify-center text-sub">
                ×
              </button>
            </li>
          ))}
        </ul>
      </Card>

      <SectionTitle
        action={
          <button type="button" className={btn.smallPrimary} onClick={() => setOpen({ log: null })}>
            + 기록
          </button>
        }
      >
        학습 현황
      </SectionTitle>
      {logs.length ? (
        <Card>
          <ul className="divide-y divide-black/5" aria-label="학습 현황">
            {logs.map(({ log, label }) => (
              <li key={log.id}>
                <button type="button" onClick={() => setOpen({ log })} className="block w-full py-3 text-left first:pt-0">
                  <span className="flex items-center gap-2">
                    {label !== null && <span className="min-w-0 break-words font-bold">{label}</span>}
                    <span className={`shrink-0 whitespace-nowrap ${label !== null ? 'text-sm text-sub' : 'font-semibold'}`}>{formatKoreanDate(log.date)}</span>
                    <span className="ml-auto flex shrink-0 gap-1">
                      {log.imported && <Badge tone="neutral">이전 기록</Badge>}
                      {!log.sessionId && !log.imported && <Badge tone="neutral">수동</Badge>}
                      {logBadge(log.status)}
                    </span>
                  </span>
                  {!log.imported && (log.excludeFromCount || log.noDeduct) && (
                    <span className="mt-1 flex gap-1" aria-label="회차 계산">
                      {log.excludeFromCount && <Badge tone="neutral">회차 제외</Badge>}
                      {log.noDeduct && <Badge tone="neutral">차감 안 함</Badge>}
                    </span>
                  )}
                  {log.progress && <span className="mt-1 block line-clamp-3 whitespace-pre-wrap break-words text-[15px]">{log.progress}</span>}
                  {log.progress && (log.comment.trim() || log.privateNote?.trim()) && <NotesDivider />}
                  {log.comment.trim() && <CommentBox text={log.comment.trim()} clampLines={3} />}
                  {log.privateNote?.trim() && <PrivateNoteBox text={log.privateNote.trim()} />}
                </button>
              </li>
            ))}
          </ul>
        </Card>
      ) : (
        <EmptyState>아직 수업 기록이 없어요.</EmptyState>
      )}

      {open === 'edit' && <StudentFormSheet d={d} student={s} onClose={close} />}
      {open === 'pin' && <ResetPinSheet student={s} onClose={close} />}
      {open === 'delete' && <DeleteStudentSheet d={d} student={s} onClose={close} onDeleted={() => navigate('/admin/students', { replace: true })} />}
      {open === 'credit' && <CreditSheet d={d} studentId={s.id} onClose={close} />}
      {open && typeof open === 'object' && 'log' in open && <LogSheet key={open.log?.id ?? 'new'} d={d} studentId={s.id} log={open.log ?? undefined} onClose={close} />}
      {open && typeof open === 'object' && 'credit' in open && (
        <ConfirmSheet
          open
          onClose={close}
          title="충전 내역을 삭제할까요?"
          message={`${formatDotDate(open.credit.date)} ${open.credit.count}회 충전을 지워요. 잔여 회차가 다시 계산돼요.`}
          confirmLabel="삭제"
          onConfirm={() => deleteCredit(open.credit)}
          busy={busy}
        />
      )}
    </div>
  )
}
