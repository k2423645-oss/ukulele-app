import { useMemo, useState } from 'react'
import { btn, Sheet } from '../../../components/Sheet'
import { Chip, Field, inputCls, Segmented, textareaCls } from '../../../components/form'
import { api } from '../../../data'
import { useAdminAction, type AdminDerived } from '../../../data/adminHooks'
import { formatKoreanDate, weekdayOf } from '../../../domain/date'
import { buildSessions, expandDates, findConflicts, MAX_WEEKS, type RepeatKind, type SessionDraft } from '../../../domain/recurrence'
import { studentColor } from '../../../domain/stats'

const WEEK = ['일', '월', '화', '수', '목', '금', '토']

export interface SessionFormInit {
  date: string
  studentIds?: string[]
  groupId?: string | null
  makeupOf?: string | null
}

/** 일정 추가 시트 (SPEC 5.3) — 열 때마다 새로 마운트해서 초기값을 반영한다 */
export function SessionFormSheet({ d, init, onClose }: { d: AdminDerived; init: SessionFormInit; onClose: () => void }) {
  const run = useAdminAction()
  const [target, setTarget] = useState<'students' | 'group'>(init.groupId ? 'group' : 'students')
  const [studentIds, setStudentIds] = useState<string[]>(init.studentIds ?? [])
  const [together, setTogether] = useState<'individual' | 'together'>('individual')
  const [groupId, setGroupId] = useState<string>(init.groupId ?? d.db.groups.find((g) => g.status === 'active')?.id ?? '')
  const [date, setDate] = useState(init.date)
  const [start, setStart] = useState('16:00')
  const [duration, setDuration] = useState(String(d.db.settings.defaultDurationMin))
  const [location, setLocation] = useState('')
  const [memo, setMemo] = useState('')
  const [repeat, setRepeat] = useState<RepeatKind>('none')
  const [weekdays, setWeekdays] = useState<number[]>([])
  const [endType, setEndType] = useState<'count' | 'until'>('count')
  const [count, setCount] = useState('8')
  const [until, setUntil] = useState('')
  const [busy, setBusy] = useState(false)

  const isMakeup = !!init.makeupOf
  const selectable = d.db.students.filter((s) => s.status !== 'ended' || studentIds.includes(s.id))
  const activeGroups = d.db.groups.filter((g) => g.status === 'active')
  const effWeekdays = weekdays.length ? weekdays : date ? [weekdayOf(date)] : []

  const draft: SessionDraft = {
    mode: target === 'group' ? 'group' : studentIds.length > 1 ? together : 'individual',
    studentIds: target === 'group' ? [] : studentIds,
    groupId: target === 'group' ? groupId : null,
    date,
    start,
    durationMin: Number(duration),
    location: location.trim(),
    memo: memo.trim(),
    repeat: {
      kind: repeat,
      weekdays: effWeekdays,
      end: endType === 'count' ? { type: 'count', count: Number(count) || 0 } : { type: 'until', date: until },
    },
    makeupOf: init.makeupOf ?? null,
  }

  // 저장 전 미리보기: 총 n건 + 시간 겹침 경고
  const preview = useMemo(() => {
    if (!date || (endType === 'until' && repeat !== 'none' && !until)) return null
    let n = 0
    const gen = () => `preview_${++n}`
    const { sessions, truncated } = buildSessions(draft, d.db.groups, gen, gen)
    return { sessions, truncated, conflicts: findConflicts(sessions, d.db.sessions) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(draft), d.db])

  const dateCount = date ? expandDates(date, draft.repeat).dates.length : 0
  const toggleStudent = (id: string) => setStudentIds((xs) => (xs.includes(id) ? xs.filter((x) => x !== id) : [...xs, id]))
  const toggleDay = (w: number) =>
    setWeekdays((xs) => {
      const base = xs.length ? xs : effWeekdays
      return base.includes(w) ? base.filter((x) => x !== w) : [...base, w].sort()
    })

  const save = async () => {
    setBusy(true)
    const r = await run((t) => api.createSessions(t, draft), `일정 ${preview?.sessions.length ?? ''}건을 추가했어요`)
    setBusy(false)
    if (r.ok) onClose()
  }

  const canSave = !!preview && preview.sessions.length > 0 && Number(duration) > 0 && !!start

  return (
    <Sheet
      open
      onClose={onClose}
      title={isMakeup ? '보강 일정 추가' : '일정 추가'}
      footer={
        <div>
          <p className="mb-2 text-center text-sm" aria-live="polite">
            {preview ? (
              <>
                총 <strong className="text-primary">{preview.sessions.length}건</strong> 생성
                {preview.truncated && <span className="text-warn"> · 최대 {MAX_WEEKS}주까지만 만들어요</span>}
              </>
            ) : (
              <span className="text-sub">날짜와 반복 조건을 입력해 주세요</span>
            )}
          </p>
          <button type="button" className={btn.primary} disabled={!canSave || busy} onClick={save}>
            {busy ? '저장 중…' : '일정 추가'}
          </button>
        </div>
      }
    >
      {isMakeup && <p className="mb-4 rounded-xl bg-primary-soft px-3 py-2 text-sm text-brown">취소된 수업의 보강 일정으로 연결돼요.</p>}

      <Field label="대상">
        <Segmented
          label="대상 종류"
          value={target}
          onChange={setTarget}
          options={[
            { value: 'students', label: '학생 선택' },
            { value: 'group', label: '단체반' },
          ]}
        />
      </Field>
      {target === 'students' ? (
        <div className="mt-3">
          <div className="flex flex-wrap gap-2" role="group" aria-label="학생 선택">
            {selectable.map((s) => (
              <Chip key={s.id} selected={studentIds.includes(s.id)} onClick={() => toggleStudent(s.id)} color={studentColor(s)}>
                {s.name}
                {s.loginId !== s.name && <span className="text-xs opacity-70">({s.loginId})</span>}
              </Chip>
            ))}
          </div>
          {studentIds.length > 1 && (
            <div className="mt-3">
              <Segmented
                label="여러 명 수업 방식"
                value={together}
                onChange={setTogether}
                options={[
                  { value: 'individual', label: '각각 개인 수업으로' },
                  { value: 'together', label: '함께 단체 수업으로' },
                ]}
              />
            </div>
          )}
        </div>
      ) : activeGroups.length ? (
        <select aria-label="단체반" value={groupId} onChange={(e) => setGroupId(e.target.value)} className={`${inputCls} mt-3`}>
          {activeGroups.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name} ({g.studentIds.length}명)
            </option>
          ))}
        </select>
      ) : (
        <p className="mt-3 text-sm text-sub">사용 중인 단체반이 없어요. 학생 탭 → 단체반에서 추가할 수 있어요.</p>
      )}

      <div className="mt-4 grid grid-cols-2 gap-3">
        <Field label="날짜" htmlFor="sf-date">
          <input id="sf-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} className={inputCls} />
        </Field>
        <Field label="시작 시간" htmlFor="sf-start">
          <input id="sf-start" type="time" value={start} step={300} onChange={(e) => setStart(e.target.value)} className={inputCls} />
        </Field>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-3">
        <Field label="수업 시간(분)" htmlFor="sf-dur">
          <input id="sf-dur" type="number" inputMode="numeric" min={10} step={10} value={duration} onChange={(e) => setDuration(e.target.value)} className={inputCls} />
        </Field>
        <Field label="장소" htmlFor="sf-loc">
          <input id="sf-loc" value={location} onChange={(e) => setLocation(e.target.value)} placeholder="작업실" className={inputCls} />
        </Field>
      </div>

      {!isMakeup && (
        <>
          <Field label="반복">
            <Segmented
              label="반복"
              value={repeat}
              onChange={setRepeat}
              options={[
                { value: 'none', label: '없음' },
                { value: 'weekly', label: '매주' },
                { value: 'biweekly', label: '격주' },
              ]}
            />
          </Field>
          {repeat !== 'none' && (
            <>
              <div className="mt-3 flex justify-between gap-1" role="group" aria-label="반복 요일">
                {WEEK.map((w, i) => (
                  <button
                    key={w}
                    type="button"
                    aria-pressed={effWeekdays.includes(i)}
                    aria-label={`${w}요일`}
                    onClick={() => toggleDay(i)}
                    className={`size-11 rounded-full text-sm font-semibold ${effWeekdays.includes(i) ? 'bg-primary text-white' : 'bg-bg text-text'}`}
                  >
                    {w}
                  </button>
                ))}
              </div>
              <div className="mt-3 grid grid-cols-[auto_1fr] items-center gap-3">
                <Segmented
                  label="반복 종료"
                  value={endType}
                  onChange={setEndType}
                  options={[
                    { value: 'count', label: '횟수' },
                    { value: 'until', label: '종료일' },
                  ]}
                />
                {endType === 'count' ? (
                  <input aria-label="반복 횟수" type="number" inputMode="numeric" min={1} value={count} onChange={(e) => setCount(e.target.value)} className={inputCls} />
                ) : (
                  <input aria-label="종료일" type="date" min={date} value={until} onChange={(e) => setUntil(e.target.value)} className={inputCls} />
                )}
              </div>
              {date && (
                <p className="mt-2 text-xs text-sub">
                  {formatKoreanDate(date)}부터 {dateCount}회 · 최대 {MAX_WEEKS}주
                </p>
              )}
            </>
          )}
        </>
      )}

      <Field label="메모" htmlFor="sf-memo">
        <textarea id="sf-memo" rows={2} value={memo} onChange={(e) => setMemo(e.target.value)} className={textareaCls} />
      </Field>

      {preview && preview.conflicts.length > 0 && (
        <div role="alert" className="mt-4 rounded-xl bg-warn/10 px-3 py-2.5 text-sm text-text">
          <p className="font-semibold text-warn">같은 학생의 시간이 겹치는 일정이 {preview.conflicts.length}건 있어요</p>
          <ul className="mt-1 space-y-0.5 text-xs">
            {preview.conflicts.slice(0, 3).map((c, i) => (
              <li key={i}>
                {formatKoreanDate(c.session.date)} {c.existing.start} · {d.nameOf(c.studentId)}
              </li>
            ))}
            {preview.conflicts.length > 3 && <li>외 {preview.conflicts.length - 3}건</li>}
          </ul>
          <p className="mt-1 text-xs text-sub">그래도 저장할 수 있어요.</p>
        </div>
      )}
    </Sheet>
  )
}
