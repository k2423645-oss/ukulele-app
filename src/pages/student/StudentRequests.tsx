import { useState, type ReactNode } from 'react'
import { sessionStore, useProfile } from '../../auth/AuthContext'
import { Card } from '../../components/Card'
import { btn } from '../../components/Sheet'
import { useToast } from '../../components/Toast'
import { Field, inputCls } from '../../components/form'
import { Badge, EmptyState, SectionTitle, SkeletonCards } from '../../components/ui'
import { requestsApi, requestsEnabled } from '../../data/requests'
import { useMyRequests } from '../../data/requestsQueries'
import { OpError } from '../../domain/errors'
import { REQUEST_LIMITS, REQUEST_TONE, REQUESTS_PER_DAY, requestInputProblem, type SongRequest } from '../../domain/requests'

/** 신청곡 준비 중 (VITE_REQUESTS_URL 없음) */
export function RequestsNotReady() {
  return (
    <Card className="text-center">
      <p className="text-3xl" aria-hidden>
        ♪
      </p>
      <p className="mt-2 font-semibold">신청곡은 준비 중이에요</p>
      <p className="mt-1 text-sm text-sub">곧 배우고 싶은 곡을 여기서 신청할 수 있어요.</p>
    </Card>
  )
}

/**
 * 목록 위 작은 상태 줄: 기기에 저장해 둔 목록을 보여 주면서 뒤에서 새로 받는 중이면 "새로고침 중",
 * 새로 받지 못했으면 "최신 목록을 받지 못했어요 · 다시 시도"
 */
export function RefreshLine({ refreshing, staleError, onRetry }: { refreshing: boolean; staleError: boolean; onRetry: () => unknown }) {
  // 줄 높이는 항상 같게 — 나타났다 사라져도 아래 목록이 움직이지 않게
  return (
    <div role="status" className="-mt-1 mb-1 flex h-6 items-center justify-end gap-1.5 text-xs text-sub">
      {refreshing ? (
        <>
          <span aria-hidden className="size-3 animate-spin rounded-full border-2 border-sub/40 border-t-sub" />
          새로고침 중
        </>
      ) : staleError ? (
        <>
          최신 목록을 받지 못했어요
          <button type="button" className="h-6 px-1 font-semibold text-primary" onClick={() => onRetry()}>
            다시 시도
          </button>
        </>
      ) : null}
    </div>
  )
}

/** 신청곡 한 줄: 곡 · 아티스트 · 참고링크 · 상태 배지 · 선생님 한마디 */
export function RequestItem({ r, extra }: { r: SongRequest; extra?: ReactNode }) {
  return (
    <div className="rounded-card bg-card p-4">
      <div className="flex items-start gap-2">
        <span className="min-w-0 flex-1">
          <span className="block break-words font-semibold">{r.title}</span>
          <span className="block text-sm text-sub">{[r.artist, r.date.slice(0, 10).replaceAll('-', '. ') + '.'].filter(Boolean).join(' · ')}</span>
        </span>
        <Badge tone={REQUEST_TONE[r.status]}>{r.status}</Badge>
      </div>
      {extra}
      {r.link && (
        <a href={r.link} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex min-h-11 max-w-full items-center truncate text-sm text-primary underline underline-offset-2">
          참고링크 열기 ↗
        </a>
      )}
      {r.comment && (
        <p className="mt-2 whitespace-pre-wrap break-words rounded-xl bg-bg px-3 py-2 text-sm">
          <span className="mb-0.5 block text-xs font-semibold text-brown">선생님 한마디</span>
          {r.comment}
        </p>
      )}
    </div>
  )
}

/** 학생 신청곡 탭 (SPEC 5.2·7.5): 신청(추가만) + 내 신청 목록 */
export default function StudentRequests() {
  const profile = useProfile()
  const toast = useToast()
  const [title, setTitle] = useState('')
  const [artist, setArtist] = useState('')
  const [link, setLink] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // 기기에 저장해 둔 목록을 먼저 보여 주고 뒤에서 새로 받는다 (로그인 직후 레이아웃에서 미리 불러옴)
  const q = useMyRequests(profile.name, sessionStore())

  if (!requestsEnabled)
    return (
      <div>
        <h1 className="sr-only">신청곡</h1>
        <RequestsNotReady />
      </div>
    )

  const submit = async () => {
    const input = { title, artist, link }
    const problem = requestInputProblem(input)
    setError(problem)
    if (problem) return
    setBusy(true)
    try {
      const added = await requestsApi.add(profile.name, input)
      q.set((old) => [added, ...old])
      setTitle('')
      setArtist('')
      setLink('')
      toast('신청했어요')
    } catch (e) {
      setError(e instanceof OpError ? e.message : '신청하지 못했어요. 다시 시도해 주세요.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div>
      <h1 className="sr-only">신청곡</h1>
      <Card>
        <h2 className="font-semibold">배우고 싶은 곡을 신청해요</h2>
        <p className="mt-1 text-xs text-sub">선생님이 확인하고 상태와 한마디를 남겨 줘요. 하루 {REQUESTS_PER_DAY}곡까지 신청할 수 있어요.</p>
        <div className="mt-4">
          <Field label="곡" htmlFor="rq-title">
            <input id="rq-title" value={title} maxLength={REQUEST_LIMITS.title} onChange={(e) => setTitle(e.target.value)} className={inputCls} placeholder="예: 소문의 낙원" />
          </Field>
          <Field label="아티스트 (선택)" htmlFor="rq-artist">
            <input id="rq-artist" value={artist} maxLength={REQUEST_LIMITS.artist} onChange={(e) => setArtist(e.target.value)} className={inputCls} placeholder="예: AKMU" />
          </Field>
          <Field label="참고링크 (선택)" htmlFor="rq-link" hint="유튜브 등 https:// 로 시작하는 주소">
            <input
              id="rq-link"
              type="url"
              inputMode="url"
              value={link}
              maxLength={REQUEST_LIMITS.link}
              onChange={(e) => setLink(e.target.value)}
              className={inputCls}
              placeholder="https://"
            />
          </Field>
        </div>
        {error && (
          <p role="alert" className="mt-3 text-sm text-warn">
            {error}
          </p>
        )}
        <button type="button" className={`${btn.primary} mt-4`} disabled={busy} onClick={submit}>
          {busy ? '신청하는 중…' : '신청하기'}
        </button>
      </Card>

      <SectionTitle>내 신청곡</SectionTitle>
      <RefreshLine refreshing={q.refreshing} staleError={q.staleError} onRetry={q.refetch} />
      {q.isPending ? (
        <SkeletonCards count={2} />
      ) : q.isError ? (
        <Card className="text-sm">
          <p className="text-warn">{q.error instanceof OpError ? q.error.message : '신청곡을 불러오지 못했어요.'}</p>
          <button type="button" className="mt-2 min-h-11 text-sm font-semibold text-primary" onClick={() => q.refetch()}>
            다시 시도
          </button>
        </Card>
      ) : q.data?.length ? (
        <ul className="space-y-2" aria-label="내 신청곡">
          {q.data.map((r) => (
            <li key={r.id}>
              <RequestItem r={r} />
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState>아직 신청한 곡이 없어요.</EmptyState>
      )}
    </div>
  )
}
