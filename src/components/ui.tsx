import type { ReactNode } from 'react'
import { Card } from './Card'

export type Tone = 'done' | 'scheduled' | 'cancelled' | 'warn' | 'neutral' | 'primary'

const TONE: Record<Tone, string> = {
  done: 'bg-done/10 text-done',
  scheduled: 'bg-scheduled/10 text-scheduled',
  cancelled: 'bg-cancelled/15 text-[#6B7684]',
  warn: 'bg-warn/10 text-warn',
  neutral: 'bg-bg text-sub',
  primary: 'bg-primary-soft text-primary',
}

/** 상태 배지 — 색만으로 구분하지 않도록 항상 문구 포함 (SPEC 9장) */
export function Badge({ tone, children }: { tone: Tone; children: ReactNode }) {
  return (
    <span className={`inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-xs font-semibold ${TONE[tone]}`}>
      {children}
    </span>
  )
}

export function ProgressBar({ value, label }: { value: number; label: string }) {
  const pct = Math.round(Math.min(1, Math.max(0, value)) * 100)
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
      className="h-2.5 w-full overflow-hidden rounded-full bg-bg"
    >
      <div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${pct}%` }} />
    </div>
  )
}

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-2 mt-6 flex items-center justify-between px-1 first:mt-0">
      <h2 className="text-[17px] font-bold">{children}</h2>
      {action}
    </div>
  )
}

export function EmptyState({ children }: { children: ReactNode }) {
  return (
    <Card className="py-8 text-center">
      <div aria-hidden className="mx-auto mb-3 size-12 rounded-full bg-peach/40" />
      <p className="text-sm text-sub">{children}</p>
    </Card>
  )
}

export function ErrorState({ onRetry }: { onRetry: () => void }) {
  return (
    <Card className="py-8 text-center" >
      <p role="alert" className="text-sm text-text">
        <span aria-hidden className="mr-1 inline-flex size-4 items-center justify-center rounded-full bg-text text-[11px] font-bold text-white">!</span>
        정보를 불러오지 못했어요.
      </p>
      <button type="button" onClick={onRetry} className="mt-4 h-11 rounded-btn bg-bg px-5 text-sm font-semibold">
        다시 시도
      </button>
    </Card>
  )
}

/** 로딩 스켈레톤 — 카드 n개 */
export function SkeletonCards({ count = 3 }: { count?: number }) {
  return (
    <div className="space-y-3" role="status" aria-label="불러오는 중">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="h-28 animate-pulse rounded-card bg-card" />
      ))}
    </div>
  )
}

/** 큰 숫자 + 단위 */
export function Stat({ label, value, unit = '회', danger = false }: { label: string; value: number; unit?: string; danger?: boolean }) {
  return (
    <div>
      <p className="text-sm text-sub">{label}</p>
      <p className={`mt-1 text-[28px] font-bold leading-none ${danger ? 'text-primary' : ''}`}>
        {value}
        <span className="ml-0.5 text-base font-semibold">{unit}</span>
      </p>
    </div>
  )
}
