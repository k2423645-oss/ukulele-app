import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Card } from '../../../components/Card'
import { btn, ConfirmSheet, Sheet } from '../../../components/Sheet'
import { useToast } from '../../../components/Toast'
import { AutoTextarea, Field, Segmented, textareaCls } from '../../../components/form'
import { EmptyState, SectionTitle, SkeletonCards } from '../../../components/ui'
import { api } from '../../../data'
import { useToken } from '../../../data/adminHooks'
import { requestsApi, requestsEnabled, RequestsKeyError } from '../../../data/requests'
import { OpError } from '../../../domain/errors'
import { REQUEST_LIMITS, REQUEST_STATUSES, type RequestStatus, type SongRequest } from '../../../domain/requests'
import { RequestItem, RequestsNotReady } from '../../student/StudentRequests'

const errorText = (e: unknown) => (e instanceof OpError ? e.message : '신청곡을 처리하지 못했어요. 다시 시도해 주세요.')

/** 신청곡 관리자 키 (admin.enc 안) */
export function useRequestsKey() {
  const token = useToken()
  return useQuery({ queryKey: ['requestsKey', token], queryFn: () => api.getRequestsKey(token), enabled: !!token })
}

/** 상태 고르기 (줄바꿈되는 칩) */
function StatusPicker({ value, onChange }: { value: RequestStatus; onChange: (s: RequestStatus) => void }) {
  return (
    <div role="radiogroup" aria-label="상태" className="flex flex-wrap gap-2">
      {REQUEST_STATUSES.map((s) => (
        <button
          key={s}
          type="button"
          role="radio"
          aria-checked={value === s}
          onClick={() => onChange(s)}
          className={`min-h-10 rounded-full px-3.5 text-sm font-medium ${value === s ? 'bg-primary text-white' : 'bg-bg text-text'}`}
        >
          {s}
        </button>
      ))}
    </div>
  )
}

function EditSheet({ r, adminKey, onClose }: { r: SongRequest; adminKey: string; onClose: () => void }) {
  const qc = useQueryClient()
  const toast = useToast()
  const [status, setStatus] = useState<RequestStatus>(r.status)
  const [comment, setComment] = useState(r.comment)
  const [busy, setBusy] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const key = ['requests', 'all', adminKey]

  const save = async () => {
    if (comment.trim().length > REQUEST_LIMITS.comment) return toast(`선생님 한마디는 ${REQUEST_LIMITS.comment}자까지 쓸 수 있어요.`, 'error')
    setBusy(true)
    try {
      const updated = await requestsApi.update(adminKey, r.id, { status, comment: comment.trim() })
      qc.setQueryData<SongRequest[]>(key, (old) => old?.map((x) => (x.id === r.id ? updated : x)))
      toast('저장했어요')
      onClose()
    } catch (e) {
      toast(errorText(e), 'error')
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    setBusy(true)
    try {
      await requestsApi.remove(adminKey, r.id)
      qc.setQueryData<SongRequest[]>(key, (old) => old?.filter((x) => x.id !== r.id))
      toast('신청곡을 지웠어요')
      onClose()
    } catch (e) {
      toast(errorText(e), 'error')
      setBusy(false)
    }
  }

  return (
    <>
      <Sheet
        open
        onClose={onClose}
        title="신청곡 관리"
        footer={
          <div className="flex gap-2">
            <button type="button" className={`${btn.secondary} flex-1`} onClick={() => setConfirmDelete(true)} disabled={busy}>
              삭제
            </button>
            <button type="button" className={`${btn.primary} flex-[2]`} onClick={save} disabled={busy}>
              {busy ? '저장 중…' : '저장'}
            </button>
          </div>
        }
      >
        <p className="font-semibold">{r.title}</p>
        <p className="text-sm text-sub">{[r.artist, `${r.student} · ${r.date}`].filter(Boolean).join(' · ')}</p>
        {r.link && (
          <a href={r.link} target="_blank" rel="noopener noreferrer" className="mt-1 inline-flex min-h-11 items-center text-sm text-primary underline underline-offset-2">
            참고링크 열기 ↗
          </a>
        )}
        <div className="mt-4">
          <Field label="상태">
            <StatusPicker value={status} onChange={setStatus} />
          </Field>
          <Field label="선생님 한마디" htmlFor="rq-comment" hint={`학생 화면에 그대로 보여요. ${REQUEST_LIMITS.comment}자까지`}>
            <AutoTextarea id="rq-comment" minRows={3} value={comment} maxLength={REQUEST_LIMITS.comment} onChange={(e) => setComment(e.target.value)} className={textareaCls} />
          </Field>
        </div>
      </Sheet>
      <ConfirmSheet
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title="신청곡을 지울까요?"
        message={`"${r.title}" 신청을 지우면 학생 화면에서도 사라져요. 되돌릴 수 없어요.`}
        confirmLabel="삭제"
        onConfirm={remove}
        busy={busy}
      />
    </>
  )
}

/** 관리자 신청곡 탭 (SPEC 5.3·7.5): 전체 목록 · 상태 필터 · 학생별 보기 · 상태·한마디 수정 · 삭제 */
export default function AdminRequests() {
  const k = useRequestsKey()
  const adminKey = k.data ?? null
  const q = useQuery({
    queryKey: ['requests', 'all', adminKey],
    queryFn: () => requestsApi.list(adminKey!),
    enabled: requestsEnabled && !!adminKey,
    staleTime: 30_000,
    retry: (n, e) => !(e instanceof RequestsKeyError) && n < 1,
  })
  const [filter, setFilter] = useState<RequestStatus | 'all'>('all')
  const [view, setView] = useState<'recent' | 'student'>('recent')
  const [editing, setEditing] = useState<SongRequest | null>(null)

  const title = <h1 className="sr-only">신청곡</h1>
  if (!requestsEnabled)
    return (
      <div>
        {title}
        <RequestsNotReady />
      </div>
    )
  if (k.isPending) return <SkeletonCards count={3} />
  if (!adminKey)
    return (
      <div>
        {title}
        <Card>
          <p className="font-semibold">신청곡 관리자 키를 먼저 넣어 주세요</p>
          <p className="mt-1 text-sm text-sub">구글 시트의 스크립트 속성 ADMIN_KEY 와 같은 키를 설정에 넣으면 신청곡을 볼 수 있어요.</p>
          <Link to="/admin/settings" className={`${btn.secondary} mt-3 flex items-center justify-center`}>
            설정으로 가기
          </Link>
        </Card>
      </div>
    )
  if (q.isPending) return <SkeletonCards count={3} />
  if (q.isError)
    return (
      <div>
        {title}
        <Card className="text-sm">
          <p className="text-warn">{errorText(q.error)}</p>
          <div className="mt-2 flex gap-4">
            <button type="button" className="min-h-11 font-semibold text-primary" onClick={() => q.refetch()}>
              다시 시도
            </button>
            {q.error instanceof RequestsKeyError && (
              <Link to="/admin/settings" className="flex min-h-11 items-center font-semibold text-primary">
                설정에서 키 확인
              </Link>
            )}
          </div>
        </Card>
      </div>
    )

  const all = q.data
  const list = filter === 'all' ? all : all.filter((r) => r.status === filter)
  const count = (s: RequestStatus | 'all') => (s === 'all' ? all.length : all.filter((r) => r.status === s).length)
  const byStudent = [...new Set(list.map((r) => r.student))].sort((a, b) => a.localeCompare(b, 'ko')).map((s) => ({ student: s, items: list.filter((r) => r.student === s) }))

  const item = (r: SongRequest, showStudent: boolean) => (
    <li key={r.id}>
      <button type="button" onClick={() => setEditing(r)} className="block w-full text-left" aria-label={`${r.title} 관리 (${r.student})`}>
        <RequestItem r={{ ...r, link: '' }} extra={showStudent ? <p className="mt-1 text-xs font-medium text-brown">{r.student}</p> : undefined} />
      </button>
    </li>
  )

  return (
    <div>
      {title}
      <div className="-mx-5 overflow-x-auto px-5 pb-1">
        <div role="radiogroup" aria-label="상태 필터" className="flex w-max gap-2">
          {(['all', ...REQUEST_STATUSES] as const).map((s) => (
            <button
              key={s}
              type="button"
              role="radio"
              aria-checked={filter === s}
              onClick={() => setFilter(s)}
              className={`min-h-10 shrink-0 rounded-full px-3.5 text-sm font-medium ${filter === s ? 'bg-primary text-white' : 'bg-card text-text'}`}
            >
              {s === 'all' ? '전체' : s} {count(s)}
            </button>
          ))}
        </div>
      </div>
      <div className="mt-3">
        <Segmented
          label="보기"
          value={view}
          onChange={setView}
          options={[
            { value: 'recent', label: '최근순' },
            { value: 'student', label: '학생별' },
          ]}
        />
      </div>

      {!list.length ? (
        <div className="mt-4">
          <EmptyState>{all.length ? '이 상태의 신청곡이 없어요.' : '아직 신청곡이 없어요.'}</EmptyState>
        </div>
      ) : view === 'recent' ? (
        <ul className="mt-4 space-y-2 lg:grid lg:grid-cols-2 lg:gap-3 lg:space-y-0" aria-label="신청곡 목록">
          {list.map((r) => item(r, true))}
        </ul>
      ) : (
        byStudent.map((g) => (
          <section key={g.student} aria-label={`${g.student} 신청곡`}>
            <SectionTitle>
              {g.student} <span className="text-sm font-normal text-sub">{g.items.length}곡</span>
            </SectionTitle>
            <ul className="space-y-2 lg:grid lg:grid-cols-2 lg:gap-3 lg:space-y-0">{g.items.map((r) => item(r, false))}</ul>
          </section>
        ))
      )}
      {editing && adminKey && <EditSheet key={editing.id} r={editing} adminKey={adminKey} onClose={() => setEditing(null)} />}
    </div>
  )
}
