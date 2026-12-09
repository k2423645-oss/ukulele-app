import { useState } from 'react'
import { btn, ConfirmSheet, Sheet } from '../../../components/Sheet'
import { Field, inputCls, textareaCls } from '../../../components/form'
import { api } from '../../../data'
import { useAdminAction, type AdminDerived } from '../../../data/adminHooks'
import { LOG_STATUS_LABEL } from '../../../domain/counts'
import { addMinutes, formatKoreanDate } from '../../../domain/date'
import type { AttendanceEntry } from '../../../domain/ops'
import type { LogStatus, Session } from '../../../domain/types'
import { sessionTitle } from './sessionUi'

const STATUSES = Object.keys(LOG_STATUS_LABEL) as LogStatus[]

/**
 * 수업 처리 시트 (SPEC 5.3).
 * - 개인: 상태 5개 중 선택 + 진도 + 코멘트(학생 공개) + 비공개 메모
 * - 단체: 학생별 상태(기본 "수업 완료") + 학생별 코멘트(선택), 공통 진도·코멘트·비공개 메모
 * - 사전 취소가 있으면 "저장하고 보강 일정 잡기"
 * - 이미 처리한 수업은 "수정"으로 열린다
 */
export function AttendanceSheet({
  d,
  session,
  presetStatus,
  onClose,
  onMakeup,
}: {
  d: AdminDerived
  session: Session
  presetStatus?: LogStatus
  onClose: () => void
  onMakeup: (session: Session, studentIds: string[]) => void
}) {
  const run = useAdminAction()
  const logs = d.db.lessonLogs.filter((l) => l.sessionId === session.id)
  const processed = logs.length > 0
  const isGroup = session.studentIds.length > 1
  const logOf = (id: string) => logs.find((l) => l.studentId === id)

  const [status, setStatus] = useState<Record<string, LogStatus>>(() =>
    Object.fromEntries(session.studentIds.map((id) => [id, presetStatus ?? logOf(id)?.status ?? 'completed'])),
  )
  const [personal, setPersonal] = useState<Record<string, string>>(() =>
    Object.fromEntries(session.studentIds.map((id) => [id, isGroup ? (logOf(id)?.comment ?? '') : ''])),
  )
  const [progress, setProgress] = useState(logs[0]?.progress ?? '')
  const [comment, setComment] = useState(isGroup ? '' : (logs[0]?.comment ?? ''))
  const [privateNote, setPrivateNote] = useState(logs[0]?.privateNote ?? '')
  const [openComment, setOpenComment] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [confirmReset, setConfirmReset] = useState(false)

  const cancelled = session.studentIds.filter((id) => status[id] === 'advance_cancel')

  const entries = (): AttendanceEntry[] =>
    session.studentIds.map((id) => ({
      studentId: id,
      status: status[id],
      progress,
      comment: [comment.trim(), (personal[id] ?? '').trim()].filter(Boolean).join('\n'),
      privateNote,
    }))

  const save = async (thenMakeup: boolean) => {
    setBusy(true)
    const r = await run((t) => api.saveAttendance(t, session.id, entries()), processed ? '수정했어요' : '수업을 처리했어요')
    setBusy(false)
    if (!r.ok) return
    onClose()
    if (thenMakeup) onMakeup(session, cancelled)
  }
  const reset = async () => {
    setBusy(true)
    const r = await run((t) => api.saveAttendance(t, session.id, []), '처리를 취소했어요')
    setBusy(false)
    if (r.ok) onClose()
  }

  return (
    <>
      <Sheet
        open={!confirmReset}
        onClose={onClose}
        title={processed ? '수업 처리 수정' : '수업 처리'}
        footer={
          <div className="space-y-2">
            {cancelled.length > 0 && (
              <button type="button" className={btn.secondary} disabled={busy} onClick={() => save(true)}>
                저장하고 보강 일정 잡기
              </button>
            )}
            <div className={processed ? 'grid grid-cols-[1fr_2fr] gap-2' : ''}>
              {processed && (
                <button type="button" className={btn.secondary} disabled={busy} onClick={() => setConfirmReset(true)}>
                  처리 취소
                </button>
              )}
              <button type="button" className={btn.primary} disabled={busy} onClick={() => save(false)}>
                {busy ? '저장 중…' : '저장'}
              </button>
            </div>
          </div>
        }
      >
        <p className="mb-4 text-sm text-sub">
          {formatKoreanDate(session.date)} {session.start}~{addMinutes(session.start, session.durationMin)} · {sessionTitle(session, d)}
        </p>

        {!isGroup ? (
          <div role="radiogroup" aria-label="수업 상태" className="grid grid-cols-3 gap-2">
            {STATUSES.map((st) => {
              const id = session.studentIds[0]
              const on = status[id] === st
              return (
                <button
                  key={st}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => setStatus({ [id]: st })}
                  className={`min-h-12 rounded-xl px-2 text-sm font-semibold ${on ? 'bg-primary text-white' : 'bg-bg text-text'}`}
                >
                  {LOG_STATUS_LABEL[st]}
                </button>
              )
            })}
          </div>
        ) : (
          <ul className="divide-y divide-black/5 rounded-xl bg-bg px-3" aria-label="학생별 상태">
            {session.studentIds.map((id) => (
              <li key={id} className="py-2.5">
                <div className="flex items-center gap-2">
                  <span className="min-w-0 flex-1 truncate font-semibold">{d.nameOf(id)}</span>
                  <select
                    aria-label={`${d.nameOf(id)} 상태`}
                    value={status[id]}
                    onChange={(e) => setStatus((s) => ({ ...s, [id]: e.target.value as LogStatus }))}
                    className="h-10 rounded-lg bg-card px-2 text-sm"
                  >
                    {STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {LOG_STATUS_LABEL[st]}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    aria-expanded={openComment === id}
                    onClick={() => setOpenComment(openComment === id ? null : id)}
                    className="min-h-10 px-1 text-xs font-medium text-brown"
                  >
                    {personal[id] ? '코멘트 ✓' : '코멘트'}
                  </button>
                </div>
                {openComment === id && (
                  <textarea
                    aria-label={`${d.nameOf(id)} 개인 코멘트`}
                    rows={2}
                    value={personal[id]}
                    onChange={(e) => setPersonal((p) => ({ ...p, [id]: e.target.value }))}
                    placeholder="이 학생에게만 보이는 코멘트"
                    className={`${textareaCls} mt-2 bg-card`}
                  />
                )}
              </li>
            ))}
          </ul>
        )}

        <Field label="진도 · 곡" htmlFor="at-progress">
          <input id="at-progress" value={progress} onChange={(e) => setProgress(e.target.value)} placeholder="예: 소문의 낙원 1절" className={inputCls} />
        </Field>
        <Field label={isGroup ? '공통 코멘트 (학생에게 보여요)' : '코멘트 (학생에게 보여요)'} htmlFor="at-comment">
          <textarea id="at-comment" rows={3} value={comment} onChange={(e) => setComment(e.target.value)} className={textareaCls} />
        </Field>
        <Field label="비공개 메모 (선생님만)" htmlFor="at-private">
          <textarea id="at-private" rows={2} value={privateNote} onChange={(e) => setPrivateNote(e.target.value)} className={textareaCls} />
        </Field>
      </Sheet>
      <ConfirmSheet
        open={confirmReset}
        onClose={() => setConfirmReset(false)}
        title="처리를 취소할까요?"
        message="이 수업의 수업 기록을 지우고 '예정'으로 되돌려요."
        confirmLabel="처리 취소"
        onConfirm={reset}
        busy={busy}
      />
    </>
  )
}
