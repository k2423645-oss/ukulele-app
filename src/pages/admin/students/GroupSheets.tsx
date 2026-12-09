import { useState } from 'react'
import { btn, ConfirmSheet, Sheet } from '../../../components/Sheet'
import { Chip, Field, inputCls, textareaCls } from '../../../components/form'
import { api } from '../../../data'
import { useAdminAction, type AdminDerived } from '../../../data/adminHooks'
import { formatKoreanDate } from '../../../domain/date'
import { futureGroupSessions, groupHasLogs } from '../../../domain/ops'
import { studentColor } from '../../../domain/stats'
import type { Group } from '../../../domain/types'

type Ask = null | 'apply' | 'inactive' | 'delete'

/** 단체반 추가·수정 (SPEC 5.3) — 명단을 바꾸면 이후 일정 반영 여부를 묻는다 */
export function GroupFormSheet({ d, group, onClose }: { d: AdminDerived; group?: Group; onClose: () => void }) {
  const run = useAdminAction()
  const [name, setName] = useState(group?.name ?? '')
  const [studentIds, setStudentIds] = useState<string[]>(group?.studentIds ?? [])
  const [memo, setMemo] = useState(group?.memo ?? '')
  const [busy, setBusy] = useState(false)
  const [ask, setAsk] = useState<Ask>(null)

  const future = group ? futureGroupSessions(d.db, group.id, d.today) : []
  const allSessions = group ? d.db.sessions.filter((s) => s.groupId === group.id) : []
  const hasLogs = group ? groupHasLogs(d.db, group.id) : false
  const rosterChanged = !!group && [...group.studentIds].sort().join() !== [...studentIds].sort().join()
  // 종료한 학생은 새로 넣을 수 없지만, 이미 명단에 있으면 보여준다
  const selectable = d.db.students.filter((s) => s.status !== 'ended' || studentIds.includes(s.id))
  const input = { name, studentIds, memo }
  const toggle = (id: string) => setStudentIds((xs) => (xs.includes(id) ? xs.filter((x) => x !== id) : [...xs, id]))

  const finish = (ok: boolean) => {
    setBusy(false)
    if (ok) onClose()
  }
  const save = async (applyToFuture: boolean) => {
    setBusy(true)
    const r = group
      ? await run((t) => api.updateGroup(t, group.id, input, applyToFuture), applyToFuture ? `저장했어요. 일정 ${future.length}건에 반영했어요` : '저장했어요')
      : await run((t) => api.createGroup(t, input), '단체반을 추가했어요')
    finish(r.ok)
  }
  const onSave = () => (rosterChanged && future.length > 0 ? setAsk('apply') : save(false))
  const setStatus = async (status: 'active' | 'inactive') => {
    setBusy(true)
    const r = await run((t) => api.setGroupStatus(t, group!.id, status), status === 'inactive' ? '사용 안 함으로 바꿨어요' : '다시 사용해요')
    finish(r.ok)
  }
  const del = async () => {
    setBusy(true)
    const r = await run((t) => api.deleteGroup(t, group!.id), '삭제했어요')
    finish(r.ok)
  }

  const sideButton = !group ? null : hasLogs ? (
    group.status === 'active' ? (
      <button type="button" className={btn.secondary} disabled={busy} onClick={() => setAsk('inactive')}>
        사용 안 함
      </button>
    ) : (
      <button type="button" className={btn.secondary} disabled={busy} onClick={() => setStatus('active')}>
        다시 사용
      </button>
    )
  ) : (
    <button type="button" className={btn.secondary} disabled={busy} onClick={() => setAsk('delete')}>
      삭제
    </button>
  )

  return (
    <>
      <Sheet
        open={!ask}
        onClose={onClose}
        title={group ? '단체반 수정' : '단체반 추가'}
        footer={
          <div className={sideButton ? 'grid grid-cols-[1fr_2fr] gap-2' : ''}>
            {sideButton}
            <button type="button" className={btn.primary} disabled={busy || !name.trim() || !studentIds.length} onClick={onSave}>
              {busy ? '저장 중…' : group ? '저장' : '단체반 추가'}
            </button>
          </div>
        }
      >
        {group?.status === 'inactive' && (
          <p className="mb-4 rounded-xl bg-bg px-3 py-2 text-sm text-sub">사용 안 함인 반이에요. 일정 추가·레슨곡 대상에서 빠져 있어요.</p>
        )}
        <Field label="반 이름" htmlFor="gr-name">
          <input id="gr-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="예: 토요 합주반" className={inputCls} />
        </Field>
        <Field label={`명단 (${studentIds.length}명)`}>
          <div className="flex flex-wrap gap-2" role="group" aria-label="명단">
            {selectable.map((s) => (
              <Chip key={s.id} selected={studentIds.includes(s.id)} onClick={() => toggle(s.id)} color={studentColor(s)}>
                {s.name}
                {s.loginId !== s.name && <span className="text-xs opacity-70">({s.loginId})</span>}
                {s.status === 'ended' && <span className="text-xs opacity-70">· 종료</span>}
              </Chip>
            ))}
          </div>
        </Field>
        {rosterChanged && future.length > 0 && (
          <p className="mt-2 text-xs text-sub">저장할 때 이후 일정 {future.length}건에도 반영할지 물어볼게요.</p>
        )}
        <Field label="메모" htmlFor="gr-memo">
          <textarea id="gr-memo" rows={2} value={memo} onChange={(e) => setMemo(e.target.value)} className={textareaCls} />
        </Field>
      </Sheet>

      {/* 명단 변경 → 이후 일정 반영 여부 */}
      <Sheet open={ask === 'apply'} onClose={() => setAsk(null)} title="이후 일정에도 반영할까요?">
        <p className="text-[15px] leading-relaxed">
          오늘 {formatKoreanDate(d.today)}부터 처리하지 않은 이 반 일정 <strong>{future.length}건</strong>의 명단을 새 명단으로 바꿔요.
        </p>
        <p className="mt-2 text-sm text-sub">이미 처리한 수업과 지난 일정은 그대로예요.</p>
        <div className="mt-5 space-y-2 pb-2">
          <button type="button" className={btn.primary} disabled={busy} onClick={() => save(true)}>
            예, 반영할게요
          </button>
          <button type="button" className={btn.secondary} disabled={busy} onClick={() => save(false)}>
            아니요, 반 명단만 바꿀게요
          </button>
        </div>
      </Sheet>

      <ConfirmSheet
        open={ask === 'inactive'}
        onClose={() => setAsk(null)}
        title="사용 안 함으로 바꿀까요?"
        message={
          <>
            <p>수업 기록이 있는 반이라 삭제 대신 사용 안 함으로 바꿔요. 일정 추가·레슨곡 대상에서 빠지고, 지난 기록에는 반 이름이 그대로 남아요.</p>
            {future.length > 0 && <p className="mt-2 text-sm text-sub">처리하지 않은 예정 일정 {future.length}건은 그대로 남아요. 필요하면 일정 탭에서 지워 주세요.</p>}
          </>
        }
        confirmLabel="사용 안 함"
        onConfirm={() => setStatus('inactive')}
        busy={busy}
      />
      <ConfirmSheet
        open={ask === 'delete'}
        onClose={() => setAsk(null)}
        title={`${group?.name} 반을 삭제할까요?`}
        message={allSessions.length ? `이 반의 일정 ${allSessions.length}건도 함께 삭제돼요. 되돌릴 수 없어요.` : '삭제하면 되돌릴 수 없어요.'}
        confirmLabel="삭제"
        onConfirm={del}
        busy={busy}
      />
    </>
  )
}
