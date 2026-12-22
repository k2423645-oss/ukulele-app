import { useState } from 'react'
import { LogCountFields, logCountOf, type LogCountValue } from '../../../components/LogCountFields'
import { btn, ConfirmSheet, Sheet } from '../../../components/Sheet'
import { AutoTextarea, Field, inputCls, Segmented, textareaCls } from '../../../components/form'
import { api } from '../../../data'
import { useAdminAction, type AdminDerived } from '../../../data/adminHooks'
import { LOG_STATUS_LABEL } from '../../../domain/counts'
import type { StudentInput } from '../../../domain/ops'
import { CommentFieldBox, NOTE_ROWS, noteTextareaCls, PrivateFieldBox } from '../../../components/LogNotes'
import type { LessonLog, LogStatus, Student, StudentStatus } from '../../../domain/types'

export const STATUS_LABEL: Record<StudentStatus, string> = { active: '수강중', paused: '휴강', ended: '종료' }

/** 학생 추가·수정 시트 */
export function StudentFormSheet({
  d,
  student,
  onClose,
  onCreated,
}: {
  d: AdminDerived
  student?: Student
  onClose: () => void
  onCreated?: (s: Student, pin: string) => void
}) {
  const run = useAdminAction()
  const [name, setName] = useState(student?.name ?? '')
  const [loginId, setLoginId] = useState(student?.loginId ?? '')
  const [loginTouched, setLoginTouched] = useState(!!student)
  const [phone, setPhone] = useState(student?.phone ?? '')
  const [guardianPhone, setGuardianPhone] = useState(student?.guardianPhone ?? '')
  const [gender, setGender] = useState(student?.gender ?? '')
  const [registeredAt, setRegisteredAt] = useState(student?.registeredAt ?? d.today)
  const [status, setStatus] = useState<StudentStatus>(student?.status ?? 'active')
  const [openingLessonCount, setOpeningLessonCount] = useState(String(student?.openingLessonCount ?? 0))
  const [openingRemaining, setOpeningRemaining] = useState(String(student?.openingRemaining ?? 0))
  const [memo, setMemo] = useState(student?.memo ?? '')
  const [busy, setBusy] = useState(false)

  const effLoginId = loginTouched ? loginId : name // DECISION: 로그인ID 기본 = 이름 (SPEC 3.1)
  const input: StudentInput = {
    name,
    loginId: effLoginId,
    phone: phone.trim(),
    guardianPhone: guardianPhone.trim(),
    gender,
    registeredAt,
    status,
    openingLessonCount: Number(openingLessonCount),
    openingRemaining: Number(openingRemaining),
    memo,
  }
  const dup = d.db.students.some((s) => s.id !== student?.id && s.loginId.trim().toLowerCase() === effLoginId.trim().toLowerCase())

  const save = async () => {
    setBusy(true)
    if (student) {
      const r = await run((t) => api.updateStudent(t, student.id, input))
      setBusy(false)
      if (r.ok) onClose()
    } else {
      const r = await run((t) => api.createStudent(t, input), '학생을 추가했어요')
      setBusy(false)
      if (r.ok) {
        onClose()
        onCreated?.(r.value.student, r.value.pin)
      }
    }
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={student ? '학생 정보 수정' : '학생 추가'}
      footer={
        <button type="button" className={btn.primary} disabled={busy || !name.trim() || !effLoginId.trim()} onClick={save}>
          {busy ? '저장 중…' : student ? '저장' : '학생 추가'}
        </button>
      }
    >
      <div className="grid grid-cols-2 gap-3">
        <Field label="이름" htmlFor="st-name">
          <input id="st-name" value={name} onChange={(e) => setName(e.target.value)} className={inputCls} />
        </Field>
        <Field label="로그인 아이디" htmlFor="st-login">
          <input
            id="st-login"
            value={effLoginId}
            onChange={(e) => {
              setLoginTouched(true)
              setLoginId(e.target.value)
            }}
            aria-invalid={dup}
            className={`${inputCls} ${dup ? 'ring-2 ring-warn' : ''}`}
          />
        </Field>
      </div>
      {dup ? (
        <p role="alert" className="mt-1.5 text-xs text-warn">
          이미 쓰는 아이디예요. 동명이인이면 "{name.trim()}2"처럼 다르게 정해 주세요.
        </p>
      ) : (
        !student && <p className="mt-1.5 text-xs text-sub">아이디는 이름으로 자동 입력돼요.</p>
      )}

      <div className="mt-4 grid grid-cols-2 gap-3">
        <Field label="연락처" htmlFor="st-phone">
          <input id="st-phone" type="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="010-0000-0000" className={inputCls} />
        </Field>
        <Field label="보호자 연락처" htmlFor="st-gphone">
          <input id="st-gphone" type="tel" inputMode="tel" value={guardianPhone} onChange={(e) => setGuardianPhone(e.target.value)} className={inputCls} />
        </Field>
      </div>
      {!student && (
        <p className="mt-1.5 text-xs leading-relaxed text-sub">
          비밀번호는 연락처 뒤 4자리로 자동으로 만들어요. 연락처가 없으면 보호자 연락처, 둘 다 없으면 임의 4자리예요.
        </p>
      )}

      <Field label="성별">
        <Segmented
          label="성별"
          value={gender}
          onChange={setGender}
          options={[
            { value: '여성', label: '여성' },
            { value: '남성', label: '남성' },
            { value: '', label: '선택 안 함' },
          ]}
        />
      </Field>
      <div className="mt-4 grid grid-cols-2 gap-3">
        <Field label="등록일" htmlFor="st-reg">
          <input id="st-reg" type="date" value={registeredAt} onChange={(e) => setRegisteredAt(e.target.value)} className={inputCls} />
        </Field>
        <Field label="잔여 회차 (도입 시점)" htmlFor="st-rem">
          <input id="st-rem" type="number" inputMode="numeric" min={0} value={openingRemaining} onChange={(e) => setOpeningRemaining(e.target.value)} className={inputCls} />
        </Field>
      </div>
      <Field label="앱 도입 전 수업 횟수" htmlFor="st-open" hint="앱을 쓰기 전에 이미 한 수업 수예요. 회차 번호가 이 다음부터 매겨져요.">
        <input id="st-open" type="number" inputMode="numeric" min={0} value={openingLessonCount} onChange={(e) => setOpeningLessonCount(e.target.value)} className={inputCls} />
      </Field>
      {student && (
        <Field label="상태" hint="종료하면 학생이 로그인할 수 없어요. 휴강은 로그인해서 기록을 볼 수 있어요.">
          <Segmented
            label="상태"
            value={status}
            onChange={setStatus}
            options={(['active', 'paused', 'ended'] as const).map((v) => ({ value: v, label: STATUS_LABEL[v] }))}
          />
        </Field>
      )}
      <Field label="메모 (선생님만)" htmlFor="st-memo">
        <textarea id="st-memo" rows={2} value={memo} onChange={(e) => setMemo(e.target.value)} className={textareaCls} />
      </Field>
    </Sheet>
  )
}

/** 새로 만든 비밀번호 안내 (원문은 이때만 볼 수 있음) */
export function PinResultSheet({ name, pin, onClose }: { name: string; pin: string; onClose: () => void }) {
  return (
    <Sheet open onClose={onClose} title="비밀번호를 알려 주세요" footer={<button type="button" className={btn.primary} onClick={onClose}>확인</button>}>
      <p className="text-[15px]">{name} 학생의 비밀번호예요.</p>
      <p className="my-5 text-center text-4xl font-bold tracking-[0.3em]" aria-label={`비밀번호 ${pin.split('').join(' ')}`}>
        {pin}
      </p>
      <p className="text-sm text-sub">이 화면을 닫으면 다시 볼 수 없어요. 잊어버리면 비밀번호를 재설정해 주세요.</p>
    </Sheet>
  )
}

/** 비밀번호 재설정 */
export function ResetPinSheet({ student, onClose }: { student: Student; onClose: () => void }) {
  const run = useAdminAction()
  const [busy, setBusy] = useState(false)
  const [pin, setPin] = useState<string | null>(null)
  const go = async (mode: 'phone' | 'random') => {
    setBusy(true)
    const r = await run((t) => api.resetPin(t, student.id, mode), '비밀번호를 재설정했어요')
    setBusy(false)
    if (r.ok) setPin(r.value.pin)
  }
  if (pin) return <PinResultSheet name={student.name} pin={pin} onClose={onClose} />
  return (
    <Sheet open onClose={onClose} title="비밀번호 재설정">
      <p className="mb-4 text-sm text-sub">새 비밀번호를 만들면 이전 비밀번호로는 로그인할 수 없어요. 저장할 때 학생 파일을 새 비밀번호로 다시 암호화해요.</p>
      <div className="space-y-2 pb-2">
        <button type="button" className={btn.secondary} disabled={busy} onClick={() => go('phone')}>
          연락처 뒤 4자리로
        </button>
        <button type="button" className={btn.secondary} disabled={busy} onClick={() => go('random')}>
          임의 4자리로
        </button>
      </div>
    </Sheet>
  )
}

/** 학생 삭제 — 수업 기록이 있으면 종료 처리 권장 */
export function DeleteStudentSheet({
  d,
  student,
  onClose,
  onDeleted,
}: {
  d: AdminDerived
  student: Student
  onClose: () => void
  onDeleted: () => void
}) {
  const run = useAdminAction()
  const [busy, setBusy] = useState(false)
  const logCount = d.db.lessonLogs.filter((l) => l.studentId === student.id).length
  const del = async () => {
    setBusy(true)
    const r = await run((t) => api.deleteStudent(t, student.id), '삭제했어요')
    setBusy(false)
    if (r.ok) onDeleted()
  }
  const end = async () => {
    setBusy(true)
    const { id: _i, pin: _p, createdAt: _c, updatedAt: _u, ...rest } = student
    const r = await run((t) => api.updateStudent(t, student.id, { ...rest, status: 'ended' }), '종료 처리했어요')
    setBusy(false)
    if (r.ok) onClose()
  }
  if (!logCount)
    return (
      <ConfirmSheet open onClose={onClose} title={`${student.name} 학생을 삭제할까요?`} message="삭제하면 되돌릴 수 없어요." confirmLabel="삭제" onConfirm={del} busy={busy} />
    )
  return (
    <Sheet open onClose={onClose} title={`${student.name} 학생을 삭제할까요?`}>
      <p className="text-[15px] leading-relaxed">
        수업 기록이 {logCount}건 있어요. 삭제하면 기록·충전 내역이 모두 지워지고 되돌릴 수 없어요.
        <br />
        <strong>기록을 남기려면 '종료 처리'를 권해요.</strong>
      </p>
      <div className="mt-4 space-y-2 pb-2">
        {student.status !== 'ended' && (
          <button type="button" className={btn.primary} disabled={busy} onClick={end}>
            종료 처리
          </button>
        )}
        <button type="button" className={btn.danger} disabled={busy} onClick={del}>
          그래도 삭제
        </button>
      </div>
    </Sheet>
  )
}

/** 회차 충전 추가 */
export function CreditSheet({ d, studentId, onClose }: { d: AdminDerived; studentId: string; onClose: () => void }) {
  const run = useAdminAction()
  const [count, setCount] = useState('10')
  const [date, setDate] = useState(d.today)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const save = async () => {
    setBusy(true)
    const r = await run((t) => api.addCredit(t, { studentId, date, count: Number(count), note }), `${count}회 충전했어요`)
    setBusy(false)
    if (r.ok) onClose()
  }
  return (
    <Sheet
      open
      onClose={onClose}
      title="회차 충전"
      footer={
        <button type="button" className={btn.primary} disabled={busy || !Number(count)} onClick={save}>
          {busy ? '저장 중…' : `+${Number(count) || 0}회 충전`}
        </button>
      }
    >
      <div className="grid grid-cols-2 gap-3">
        <Field label="충전 횟수" htmlFor="cr-count" hint="잘못 충전했으면 -1 처럼 음수로 조정할 수 있어요.">
          <input id="cr-count" type="number" inputMode="numeric" value={count} onChange={(e) => setCount(e.target.value)} className={inputCls} />
        </Field>
        <Field label="날짜" htmlFor="cr-date">
          <input id="cr-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} className={inputCls} />
        </Field>
      </div>
      <Field label="메모" htmlFor="cr-note">
        <input id="cr-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="예: 10회 등록" className={inputCls} />
      </Field>
    </Sheet>
  )
}

const STATUSES = Object.keys(LOG_STATUS_LABEL) as LogStatus[]

/** 수업 기록 추가·수정 (일정과 무관한 수동 기록 가능) */
export function LogSheet({ d, studentId, log, onClose }: { d: AdminDerived; studentId: string; log?: LessonLog; onClose: () => void }) {
  const run = useAdminAction()
  const [date, setDate] = useState(log?.date ?? d.today)
  const [status, setStatus] = useState<LogStatus>(log?.status ?? 'completed')
  const [progress, setProgress] = useState(log?.progress ?? '')
  const [comment, setComment] = useState(log?.comment ?? '')
  const [privateNote, setPrivateNote] = useState(log?.privateNote ?? '')
  const [count, setCount] = useState<LogCountValue>(() => logCountOf(log))
  const [busy, setBusy] = useState(false)
  const [confirmDel, setConfirmDel] = useState(false)

  const save = async () => {
    setBusy(true)
    const r = await run((t) => api.saveLog(t, log?.id ?? null, { studentId, date, status, progress, comment, privateNote, ...count }))
    setBusy(false)
    if (r.ok) onClose()
  }
  const del = async () => {
    setBusy(true)
    const r = await run((t) => api.deleteLog(t, log!.id), '삭제했어요')
    setBusy(false)
    if (r.ok) onClose()
  }

  return (
    <>
      <Sheet
        open={!confirmDel}
        onClose={onClose}
        title={log ? '기록 수정' : '기록 추가'}
        footer={
          <div className={log ? 'grid grid-cols-[1fr_2fr] gap-2' : ''}>
            {log && (
              <button type="button" className={btn.secondary} disabled={busy} onClick={() => setConfirmDel(true)}>
                삭제
              </button>
            )}
            <button type="button" className={btn.primary} disabled={busy || !date} onClick={save}>
              {busy ? '저장 중…' : '저장'}
            </button>
          </div>
        }
      >
        {log?.imported && <p className="mb-3 rounded-xl bg-bg px-3 py-2 text-sm text-sub">엑셀에서 옮겨 온 이전 기록이에요. 횟수 계산에는 들어가지 않아요.</p>}
        <Field label="날짜" htmlFor="lg-date">
          <input id="lg-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} className={inputCls} />
        </Field>
        <Field label="상태">
          <div role="radiogroup" aria-label="수업 상태" className="grid grid-cols-3 gap-2">
            {STATUSES.map((st) => (
              <button
                key={st}
                type="button"
                role="radio"
                aria-checked={status === st}
                onClick={() => setStatus(st)}
                className={`min-h-11 rounded-xl px-1 text-sm font-semibold ${status === st ? 'bg-primary text-white' : 'bg-bg text-text'}`}
              >
                {LOG_STATUS_LABEL[st]}
              </button>
            ))}
          </div>
        </Field>
        <LogCountFields idPrefix="lg-count" value={count} onChange={setCount} />
        <Field label="수업 내용" htmlFor="lg-progress">
          <AutoTextarea id="lg-progress" minRows={8} value={progress} onChange={(e) => setProgress(e.target.value)} placeholder="카톡 내용을 그대로 붙여 넣어도 돼요" className={textareaCls} />
        </Field>
        <CommentFieldBox htmlFor="lg-comment">
          <AutoTextarea id="lg-comment" minRows={NOTE_ROWS} value={comment} onChange={(e) => setComment(e.target.value)} className={noteTextareaCls} />
        </CommentFieldBox>
        <PrivateFieldBox htmlFor="lg-private">
          <AutoTextarea id="lg-private" minRows={NOTE_ROWS} value={privateNote} onChange={(e) => setPrivateNote(e.target.value)} placeholder="선생님만 보는 메모" className={noteTextareaCls} />
        </PrivateFieldBox>
      </Sheet>
      <ConfirmSheet open={confirmDel} onClose={() => setConfirmDel(false)} title="기록을 삭제할까요?" message="삭제하면 되돌릴 수 없어요. 횟수도 다시 계산돼요." confirmLabel="삭제" onConfirm={del} busy={busy} />
    </>
  )
}
