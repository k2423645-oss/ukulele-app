import { useState } from 'react'
import { btn, ConfirmSheet, Sheet } from '../../../components/Sheet'
import { AutoTextarea, Field, textareaCls } from '../../../components/form'
import { api } from '../../../data'
import { useAdminAction, type AdminDerived } from '../../../data/adminHooks'
import { LOG_STATUS_LABEL } from '../../../domain/counts'
import { addMinutes, formatKoreanDate } from '../../../domain/date'
import type { AttendanceEntry } from '../../../domain/ops'
import type { LogStatus, Session } from '../../../domain/types'
import { CommentFieldBox, NOTE_ROWS, noteTextareaCls, PrivateFieldBox } from '../../../components/LogNotes'
import { sessionTitle } from './sessionUi'
import { LogCountFields, logCountOf, type LogCountValue } from '../../../components/LogCountFields'

const STATUSES = Object.keys(LOG_STATUS_LABEL) as LogStatus[]

/**
 * 수업 처리 시트 (SPEC 5.3).
 * - 개인: 상태 5개 중 선택 + 수업 내용(여러 줄) + 코멘트(학생 공개, 짧게) + 비공개 메모
 * - 단체: 학생별 상태(기본 "수업 완료") + 공통 수업 내용(반 전체 적용) + 학생별 코멘트 + 비공개 메모
 * - 데이터 필드 이름은 progress 그대로, 화면 라벨만 "수업 내용"
 * - 단체의 옛 기록(공통+개인 코멘트가 합쳐 저장됨)은 학생별 코멘트 칸에 그대로 보인다
 * - 회차 표기(비우면 자동 번호)·회차 번호에서 제외·잔여 회차 차감 안 함 — 학생별, 상태 바로 아래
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
  // 학생별 코멘트 (개인 수업은 1명뿐)
  const [comment, setComment] = useState<Record<string, string>>(() =>
    Object.fromEntries(session.studentIds.map((id) => [id, logOf(id)?.comment ?? ''])),
  )
  // 학생별 회차 표기·제외·차감 안 함
  const [count, setCount] = useState<Record<string, LogCountValue>>(() =>
    Object.fromEntries(session.studentIds.map((id) => [id, logCountOf(logOf(id))])),
  )
  const [progress, setProgress] = useState(logs[0]?.progress ?? '')
  const [privateNote, setPrivateNote] = useState(logs[0]?.privateNote ?? '')
  const [busy, setBusy] = useState(false)
  const [confirmReset, setConfirmReset] = useState(false)

  const cancelled = session.studentIds.filter((id) => status[id] === 'advance_cancel')

  const entries = (): AttendanceEntry[] =>
    session.studentIds.map((id) => ({
      studentId: id,
      status: status[id],
      progress,
      comment: comment[id] ?? '',
      privateNote,
      ...count[id],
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

        {!isGroup && (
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
        )}
        {!isGroup && (
          <LogCountFields
            idPrefix="at-count"
            value={count[session.studentIds[0]]}
            onChange={(v) => setCount({ [session.studentIds[0]]: v })}
          />
        )}
        {isGroup && (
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
                </div>
                <LogCountFields
                  idPrefix={`at-count-${id}`}
                  compact
                  name={d.nameOf(id)}
                  value={count[id]}
                  onChange={(v) => setCount((c) => ({ ...c, [id]: v }))}
                />
              </li>
            ))}
          </ul>
        )}

        <Field label={isGroup ? '수업 내용 (반 전체에 같이 보여요)' : '수업 내용'} htmlFor="at-progress">
          <AutoTextarea
            id="at-progress"
            minRows={8}
            value={progress}
            onChange={(e) => setProgress(e.target.value)}
            placeholder={'예:\n- 개방현: 솔도미라 (GCEA)\n- 소문의 낙원 1절\n카톡 내용을 그대로 붙여 넣어도 돼요'}
            className={textareaCls}
          />
        </Field>
        {isGroup ? (
          <CommentFieldBox hint="학생별로 그 학생에게만 보여요">
            <ul className="space-y-2">
              {session.studentIds.map((id) => (
                <li key={id}>
                  <label htmlFor={`at-comment-${id}`} className="mb-1 block text-xs font-semibold text-brown">
                    {d.nameOf(id)}
                  </label>
                  <AutoTextarea
                    id={`at-comment-${id}`}
                    aria-label={`${d.nameOf(id)} 코멘트`}
                    minRows={NOTE_ROWS}
                    value={comment[id]}
                    onChange={(e) => setComment((c) => ({ ...c, [id]: e.target.value }))}
                    className={noteTextareaCls}
                  />
                </li>
              ))}
            </ul>
          </CommentFieldBox>
        ) : (
          <CommentFieldBox htmlFor="at-comment">
            <AutoTextarea
              id="at-comment"
              minRows={NOTE_ROWS}
              value={comment[session.studentIds[0]]}
              onChange={(e) => setComment({ [session.studentIds[0]]: e.target.value })}
              className={noteTextareaCls}
            />
          </CommentFieldBox>
        )}
        <PrivateFieldBox htmlFor="at-private">
          <AutoTextarea id="at-private" minRows={NOTE_ROWS} value={privateNote} onChange={(e) => setPrivateNote(e.target.value)} placeholder="선생님만 보는 메모" className={noteTextareaCls} />
        </PrivateFieldBox>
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
