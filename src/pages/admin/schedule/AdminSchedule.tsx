import { useMemo, useState } from 'react'
import { Card } from '../../../components/Card'
import { Fab } from '../../../components/Fab'
import { btn, ConfirmSheet, Sheet } from '../../../components/Sheet'
import { Field, inputCls } from '../../../components/form'
import { ErrorState, SectionTitle, SkeletonCards } from '../../../components/ui'
import { api } from '../../../data'
import { useAdminAction, useAdminData, useAdminDerived } from '../../../data/adminHooks'
import { formatKoreanDate, todaySeoul, ymOf } from '../../../domain/date'
import type { Session } from '../../../domain/types'
import { AdminCalendar } from './AdminCalendar'
import { AdminSessionCard } from './sessionUi'
import { useScheduleSheets } from './useScheduleSheets'

export default function AdminSchedule() {
  const q = useAdminData()
  const d = useAdminDerived(q.data)
  const run = useAdminAction()
  const sheets = useScheduleSheets(d)
  const [selected, setSelected] = useState(todaySeoul)
  const [month, setMonth] = useState(() => ymOf(todaySeoul()))
  const [filter, setFilter] = useState('all') // all | s:<id> | g:<id>
  const [selecting, setSelecting] = useState(false)
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [batch, setBatch] = useState<null | 'retime' | 'move' | 'delete'>(null)
  const [batchTime, setBatchTime] = useState('16:00')
  const [batchDays, setBatchDays] = useState('7')
  const [busy, setBusy] = useState(false)

  const filtered = useMemo(() => {
    const all = q.data?.sessions ?? []
    if (filter.startsWith('s:')) return all.filter((s) => s.studentIds.includes(filter.slice(2)))
    if (filter.startsWith('g:')) return all.filter((s) => s.groupId === filter.slice(2))
    return all
  }, [q.data, filter])

  const byDate = useMemo(() => {
    const m = new Map<string, Session[]>()
    for (const s of [...filtered].sort((a, b) => a.start.localeCompare(b.start))) m.set(s.date, [...(m.get(s.date) ?? []), s])
    return m
  }, [filtered])

  if (q.isPending) return <SkeletonCards count={2} />
  if (q.isError || !d) return <ErrorState onRetry={() => q.refetch()} />

  const ofDay = byDate.get(selected) ?? []
  const toggle = (id: string) =>
    setPicked((p) => {
      const n = new Set(p)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })
  const startSelecting = (id?: string) => {
    setSelecting(true)
    setPicked(new Set(id ? [id] : []))
  }
  const stopSelecting = () => {
    setSelecting(false)
    setPicked(new Set())
  }
  const runBatch = async () => {
    if (!batch) return
    const op =
      batch === 'delete' ? ({ op: 'delete' } as const) : batch === 'move' ? ({ op: 'move', days: Number(batchDays) } as const) : ({ op: 'retime', start: batchTime } as const)
    setBusy(true)
    const r = await run((t) => api.batchSessions(t, [...picked], op), batch === 'delete' ? `${picked.size}건을 삭제했어요` : `${picked.size}건을 바꿨어요`)
    setBusy(false)
    if (r.ok) {
      setBatch(null)
      stopSelecting()
    }
  }

  return (
    <div>
      <h1 className="sr-only">일정</h1>
      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_400px] lg:items-start lg:gap-6">
      <div>
      <select aria-label="일정 필터" value={filter} onChange={(e) => setFilter(e.target.value)} className={`${inputCls} mb-3 bg-card`}>
        <option value="all">전체 일정</option>
        <optgroup label="단체반">
          {d.db.groups.map((g) => (
            <option key={g.id} value={`g:${g.id}`}>
              {g.name}
              {g.status === 'inactive' ? ' (사용 안 함)' : ''}
            </option>
          ))}
        </optgroup>
        <optgroup label="학생">
          {d.db.students.map((s) => (
            <option key={s.id} value={`s:${s.id}`}>
              {s.name}
              {s.loginId !== s.name ? ` (${s.loginId})` : ''}
            </option>
          ))}
        </optgroup>
      </select>

      <Card className="px-2 pb-2">
        <AdminCalendar d={d} month={month} onMonthChange={setMonth} selected={selected} onSelect={setSelected} byDate={byDate} />
      </Card>
      </div>

      <div className="mt-6 lg:mt-0">
      <SectionTitle
        action={
          ofDay.length > 0 && (
            <button type="button" onClick={() => (selecting ? stopSelecting() : startSelecting())} className="min-h-11 px-1 text-sm font-medium text-sub">
              {selecting ? '선택 끝내기' : '여러 개 선택'}
            </button>
          )
        }
      >
        {formatKoreanDate(selected)}
      </SectionTitle>
      {ofDay.length ? (
        <ul className="space-y-2" aria-label="선택한 날 일정">
          {ofDay.map((s) => (
            <AdminSessionCard
              key={s.id}
              s={s}
              d={d}
              selecting={selecting}
              selected={picked.has(s.id)}
              onToggleSelect={() => toggle(s.id)}
              onLongPress={() => startSelecting(s.id)}
              actions={
                <>
                  <button type="button" className={`${btn.smallPrimary} flex-1`} onClick={() => sheets.attend(s)}>
                    {s.state === 'scheduled' ? '수업 처리' : '처리 수정'}
                  </button>
                  <button type="button" className={`${btn.small} flex-1`} onClick={() => sheets.edit(s)}>
                    일정 수정
                  </button>
                  {s.state === 'scheduled' && (
                    <button type="button" className={`${btn.small} flex-1`} onClick={() => sheets.attend(s, 'advance_cancel')}>
                      일정 취소
                    </button>
                  )}
                </>
              }
            />
          ))}
        </ul>
      ) : (
        <Card className="text-sm text-sub">이 날은 일정이 없어요. + 버튼으로 추가할 수 있어요.</Card>
      )}
      {!selecting && ofDay.length > 0 && <p className="mt-2 px-1 text-xs text-sub">일정을 길게 누르면 여러 개를 한 번에 바꿀 수 있어요.</p>}
      </div>
      </div>

      {selecting && <div aria-hidden className="h-24" />}
      {selecting ? (
        <div className="fixed inset-x-0 bottom-[calc(56px+env(safe-area-inset-bottom))] z-20 mx-auto max-w-[480px] border-t lg:max-w-[1200px] border-black/5 bg-card px-4 py-3">
          <p className="mb-2 text-sm font-semibold" aria-live="polite">
            {picked.size}개 선택
          </p>
          <div className="grid grid-cols-3 gap-2">
            <button type="button" className={btn.small} disabled={!picked.size} onClick={() => setBatch('retime')}>
              시간 변경
            </button>
            <button type="button" className={btn.small} disabled={!picked.size} onClick={() => setBatch('move')}>
              날짜 이동
            </button>
            <button type="button" className={btn.small} disabled={!picked.size} onClick={() => setBatch('delete')}>
              삭제
            </button>
          </div>
        </div>
      ) : (
        <Fab label="일정 추가" onClick={() => sheets.add({ date: selected })} />
      )}

      <Sheet
        open={batch === 'retime' || batch === 'move'}
        onClose={() => setBatch(null)}
        title={batch === 'retime' ? `${picked.size}건 시간 변경` : `${picked.size}건 날짜 이동`}
        footer={
          <button type="button" className={btn.primary} disabled={busy} onClick={runBatch}>
            {busy ? '저장 중…' : '적용'}
          </button>
        }
      >
        {batch === 'retime' ? (
          <Field label="새 시작 시간" htmlFor="b-time">
            <input id="b-time" type="time" step={300} value={batchTime} onChange={(e) => setBatchTime(e.target.value)} className={inputCls} />
          </Field>
        ) : (
          <Field label="며칠 옮길까요?" htmlFor="b-days" hint="앞당기려면 -1 처럼 음수로 입력해요.">
            <input id="b-days" type="number" inputMode="numeric" value={batchDays} onChange={(e) => setBatchDays(e.target.value)} className={inputCls} />
          </Field>
        )}
      </Sheet>
      <ConfirmSheet
        open={batch === 'delete'}
        onClose={() => setBatch(null)}
        title={`${picked.size}건을 삭제할까요?`}
        message="처리한 수업이 있으면 수업 기록은 남기고 일정만 지워요."
        confirmLabel="삭제"
        onConfirm={runBatch}
        busy={busy}
      />
      {sheets.element}
    </div>
  )
}
