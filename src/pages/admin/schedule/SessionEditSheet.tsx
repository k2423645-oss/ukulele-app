import { useState } from 'react'
import { btn, ConfirmSheet, ScopeSheet, Sheet } from '../../../components/Sheet'
import { Field, inputCls, textareaCls } from '../../../components/form'
import { api } from '../../../data'
import { useAdminAction, type AdminDerived } from '../../../data/adminHooks'
import type { SessionPatch } from '../../../domain/ops'
import type { Scope } from '../../../domain/recurrence'
import type { Session } from '../../../domain/types'
import { sessionTitle } from './sessionUi'

/** 일정 수정·삭제 (반복이면 범위 선택) */
export function SessionEditSheet({ d, session, onClose }: { d: AdminDerived; session: Session; onClose: () => void }) {
  const run = useAdminAction()
  const [date, setDate] = useState(session.date)
  const [start, setStart] = useState(session.start)
  const [duration, setDuration] = useState(String(session.durationMin))
  const [location, setLocation] = useState(session.location)
  const [memo, setMemo] = useState(session.memo)
  const [busy, setBusy] = useState(false)
  const [ask, setAsk] = useState<null | 'save' | 'delete' | 'confirmDelete'>(null)

  const inSeries = !!session.seriesId && d.db.sessions.filter((s) => s.seriesId === session.seriesId).length > 1
  const hasLogs = d.db.lessonLogs.some((l) => l.sessionId === session.id)

  const patch = (): SessionPatch => {
    const p: SessionPatch = {}
    if (date !== session.date) p.date = date
    if (start !== session.start) p.start = start
    if (Number(duration) !== session.durationMin) p.durationMin = Number(duration)
    if (location.trim() !== session.location) p.location = location.trim()
    if (memo.trim() !== session.memo) p.memo = memo.trim()
    return p
  }

  const doSave = async (scope: Scope) => {
    setBusy(true)
    const r = await run((t) => api.updateSession(t, session.id, scope, patch()))
    setBusy(false)
    if (r.ok) onClose()
  }
  const doDelete = async (scope: Scope) => {
    setBusy(true)
    const r = await run((t) => api.deleteSession(t, session.id, scope), '삭제했어요')
    setBusy(false)
    if (r.ok) onClose()
  }

  const onSave = () => {
    const p = patch()
    if (!Object.keys(p).length) return onClose()
    // 날짜 변경은 이 일정만 (반복 묶음 전체 날짜 이동은 일괄 선택의 "날짜 이동"으로)
    if (!inSeries || p.date) return doSave('one')
    setAsk('save')
  }

  return (
    <>
      <Sheet
        open={!ask}
        onClose={onClose}
        title="일정 수정"
        footer={
          <div className="grid grid-cols-[1fr_2fr] gap-2">
            <button type="button" className={btn.secondary} onClick={() => setAsk(inSeries ? 'delete' : 'confirmDelete')} disabled={busy}>
              삭제
            </button>
            <button type="button" className={btn.primary} onClick={onSave} disabled={busy || !start || !(Number(duration) > 0)}>
              {busy ? '저장 중…' : '저장'}
            </button>
          </div>
        }
      >
        <p className="mb-4 text-sm text-sub">
          {sessionTitle(session, d)}
          {inSeries && ' · 반복 일정'}
        </p>
        <div className="grid grid-cols-2 gap-3">
          <Field label="날짜" htmlFor="se-date" hint={inSeries ? '날짜를 바꾸면 이 일정만 바뀌어요' : undefined}>
            <input id="se-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} className={inputCls} />
          </Field>
          <Field label="시작 시간" htmlFor="se-start">
            <input id="se-start" type="time" step={300} value={start} onChange={(e) => setStart(e.target.value)} className={inputCls} />
          </Field>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-3">
          <Field label="수업 시간(분)" htmlFor="se-dur">
            <input id="se-dur" type="number" inputMode="numeric" min={10} step={10} value={duration} onChange={(e) => setDuration(e.target.value)} className={inputCls} />
          </Field>
          <Field label="장소" htmlFor="se-loc">
            <input id="se-loc" value={location} onChange={(e) => setLocation(e.target.value)} className={inputCls} />
          </Field>
        </div>
        <Field label="메모" htmlFor="se-memo">
          <textarea id="se-memo" rows={2} value={memo} onChange={(e) => setMemo(e.target.value)} className={textareaCls} />
        </Field>
      </Sheet>

      <ScopeSheet open={ask === 'save'} onClose={() => setAsk(null)} title="어디까지 바꿀까요?" onPick={doSave} busy={busy} />
      <ScopeSheet open={ask === 'delete'} onClose={() => setAsk(null)} title="어디까지 삭제할까요?" onPick={doDelete} busy={busy} danger />
      <ConfirmSheet
        open={ask === 'confirmDelete'}
        onClose={() => setAsk(null)}
        title="일정을 삭제할까요?"
        message={hasLogs ? '이미 처리한 수업이에요. 일정만 지우고 수업 기록은 남겨 둬요.' : '삭제하면 되돌릴 수 없어요.'}
        confirmLabel="삭제"
        onConfirm={() => doDelete('one')}
        busy={busy}
      />
    </>
  )
}
