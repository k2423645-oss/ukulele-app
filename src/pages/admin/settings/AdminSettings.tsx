import { useState } from 'react'
import { useAuth } from '../../../auth/AuthContext'
import { Card } from '../../../components/Card'
import { btn, ConfirmSheet } from '../../../components/Sheet'
import { Field, inputCls, Toggle } from '../../../components/form'
import { ErrorState, SectionTitle, SkeletonCards } from '../../../components/ui'
import { api } from '../../../data'
import { useAdminAction, useAdminData } from '../../../data/adminHooks'
import { LOG_STATUS_LABEL } from '../../../domain/counts'
import { GitHubSection } from './GitHubSection'
import type { Database, LogStatus } from '../../../domain/types'

const STATUSES = Object.keys(LOG_STATUS_LABEL) as LogStatus[]

function GeneralForm({ db }: { db: Database }) {
  const run = useAdminAction()
  const s = db.settings
  const [appName, setAppName] = useState(s.appName)
  const [songsLabel, setSongsLabel] = useState(s.labels.songs)
  const [duration, setDuration] = useState(String(s.defaultDurationMin))
  const [threshold, setThreshold] = useState(String(s.lowRemainingThreshold))
  const [busy, setBusy] = useState(false)
  const save = async () => {
    setBusy(true)
    await run((t) =>
      api.updateSettings(t, {
        appName,
        labels: { songs: songsLabel },
        defaultDurationMin: Number(duration),
        lowRemainingThreshold: Number(threshold),
      }),
    )
    setBusy(false)
  }
  return (
    <Card>
      <div className="grid grid-cols-2 gap-3">
        <Field label="앱 이름" htmlFor="set-app">
          <input id="set-app" value={appName} onChange={(e) => setAppName(e.target.value)} className={inputCls} />
        </Field>
        <Field label="곡 메뉴 이름" htmlFor="set-label">
          <input id="set-label" value={songsLabel} onChange={(e) => setSongsLabel(e.target.value)} className={inputCls} />
        </Field>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-3">
        <Field label="기본 수업 시간(분)" htmlFor="set-dur">
          <input id="set-dur" type="number" inputMode="numeric" min={10} step={10} value={duration} onChange={(e) => setDuration(e.target.value)} className={inputCls} />
        </Field>
        <Field label="잔여 경고 기준(회)" htmlFor="set-th">
          <input id="set-th" type="number" inputMode="numeric" min={0} value={threshold} onChange={(e) => setThreshold(e.target.value)} className={inputCls} />
        </Field>
      </div>
      <p className="mt-1.5 text-xs text-sub">잔여 회차가 기준 이하이면 "회차 충전 필요"를 보여줘요.</p>
      <button type="button" className={`${btn.primary} mt-4`} disabled={busy} onClick={save}>
        {busy ? '저장 중…' : '저장'}
      </button>
    </Card>
  )
}

export default function AdminSettings() {
  const q = useAdminData()
  const run = useAdminAction()
  const { logout } = useAuth()
  const [confirmReset, setConfirmReset] = useState(false)
  const [busy, setBusy] = useState(false)

  if (q.isPending) return <SkeletonCards count={3} />
  if (q.isError || !q.data) return <ErrorState onRetry={() => q.refetch()} />
  const db = q.data
  const rules = db.settings.deductRules

  const setRule = (st: LogStatus, on: boolean) =>
    run((t) => api.updateSettings(t, { deductRules: { ...rules, [st]: on } }), `${LOG_STATUS_LABEL[st]}: ${on ? '차감' : '차감 안 함'}으로 바꿨어요`)

  const exportJson = async () => {
    const r = await run((t) => api.exportData(t), '백업 파일을 만들었어요')
    if (!r.ok) return
    const blob = new Blob([JSON.stringify(r.value, null, 2)], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `ukulele-backup-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  const reset = async () => {
    setBusy(true)
    const r = await run((t) => api.resetSampleData!(t), '샘플 데이터로 초기화했어요')
    setBusy(false)
    if (r.ok) setConfirmReset(false)
  }

  return (
    <div>
      <h1 className="sr-only">설정</h1>
      <div className="lg:grid lg:grid-cols-2 lg:items-start lg:gap-6">
      <div>
      <SectionTitle>기본</SectionTitle>
      {/* key: 초기화·다른 기기 변경 후 폼 값을 새로 맞춤 */}
      <GeneralForm key={JSON.stringify(db.settings)} db={db} />

      <SectionTitle>회차 차감 규칙</SectionTitle>
      <Card>
        <p className="mb-2 text-sm text-sub">켜 둔 상태는 잔여 회차에서 1회 빠져요. 바꾸면 모든 학생의 잔여 회차가 바로 다시 계산돼요.</p>
        <ul className="divide-y divide-black/5" aria-label="상태별 차감">
          {STATUSES.map((st) => (
            <li key={st} className="flex min-h-14 items-center justify-between">
              <span className="font-medium">{LOG_STATUS_LABEL[st]}</span>
              <span className="flex items-center gap-2">
                <span className="text-sm text-sub">{rules[st] ? '차감' : '차감 안 함'}</span>
                <Toggle checked={rules[st]} onChange={(v) => setRule(st, v)} label={`${LOG_STATUS_LABEL[st]} 차감`} />
              </span>
            </li>
          ))}
        </ul>
        <p className="mt-2 text-xs text-sub">단체 수업도 학생마다 1회씩 같은 규칙으로 차감해요.</p>
      </Card>

      </div>

      <div className="mt-6 lg:mt-0">
      {api.github && <GitHubSection />}

      <SectionTitle>데이터</SectionTitle>
      <Card className="space-y-2">
        <button type="button" className={btn.secondary} onClick={exportJson}>
          백업 내보내기 (JSON)
        </button>
        <p className="text-xs text-sub">백업 파일에는 연락처·학생 비밀번호 원문이 있어요. 안전한 곳에 보관하고 공유하지 마세요.</p>
        {api.resetSampleData && (
          <>
            <button type="button" className={btn.secondary} onClick={() => setConfirmReset(true)}>
              샘플 데이터로 초기화
            </button>
            <p className="text-xs text-sub">프로토타입 전용이에요. 이 브라우저에 저장된 변경을 모두 지우고 처음 샘플 데이터로 돌아가요.</p>
          </>
        )}
      </Card>

      <SectionTitle>계정</SectionTitle>
      <Card>
        <button type="button" onClick={logout} className={btn.secondary}>
          로그아웃
        </button>
      </Card>
      </div>
      </div>

      <ConfirmSheet
        open={confirmReset}
        onClose={() => setConfirmReset(false)}
        title="샘플 데이터로 초기화할까요?"
        message="추가·수정한 일정, 학생, 기록, 레슨곡, 설정이 모두 지워지고 처음 샘플 데이터로 돌아가요. 되돌릴 수 없어요."
        confirmLabel="초기화"
        onConfirm={reset}
        busy={busy}
      />
    </div>
  )
}
