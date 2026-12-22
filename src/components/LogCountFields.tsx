import { inputCls } from './form'

export interface LogCountValue {
  label: string
  excludeFromCount: boolean
  noDeduct: boolean
}

/** 기록에서 입력값으로 (없으면 기본값) */
export function logCountOf(l?: { label?: string; excludeFromCount?: boolean; noDeduct?: boolean }): LogCountValue {
  return { label: l?.label ?? '', excludeFromCount: !!l?.excludeFromCount, noDeduct: !!l?.noDeduct }
}

function Check({ id, checked, onChange, children, ariaLabel }: { id: string; checked: boolean; onChange: (v: boolean) => void; children: string; ariaLabel?: string }) {
  return (
    <label htmlFor={id} className="flex min-h-11 cursor-pointer items-center gap-2 text-sm">
      <input id={id} type="checkbox" aria-label={ariaLabel} checked={checked} onChange={(e) => onChange(e.target.checked)} className="size-5 shrink-0 accent-primary" />
      {children}
    </label>
  )
}

/**
 * 회차 표기(직접 입력, 비우면 자동 번호) + "회차 번호에서 제외" + "잔여 회차 차감 안 함" (SPEC 4.4·4.8).
 * 상태 버튼 바로 아래에 둔다.
 */
export function LogCountFields({
  idPrefix,
  value,
  onChange,
  compact = false,
  name,
}: {
  idPrefix: string
  value: LogCountValue
  onChange: (v: LogCountValue) => void
  /** 단체 수업 학생별 줄 안에서 (라벨 숨김) */
  compact?: boolean
  /** 접근성 라벨 앞에 붙는 학생 이름 (단체 수업) */
  name?: string
}) {
  const set = (patch: Partial<LogCountValue>) => onChange({ ...value, ...patch })
  const pre = name ? `${name} ` : ''
  return (
    <div className={compact ? 'mt-2' : 'field mt-4'}>
      {!compact && (
        <label htmlFor={`${idPrefix}-label`} className="mb-1.5 block text-sm font-medium text-sub">
          회차 표기
        </label>
      )}
      <input
        id={`${idPrefix}-label`}
        aria-label={compact ? `${pre}회차 표기` : undefined}
        value={value.label}
        onChange={(e) => set({ label: e.target.value })}
        maxLength={20}
        placeholder={compact ? '회차 표기 · 비우면 자동 번호' : '비우면 자동 번호 (예: 체험)'}
        className={compact ? `${inputCls} h-10 bg-card text-sm` : inputCls}
      />
      <div className="mt-1 flex flex-wrap gap-x-4">
        <Check id={`${idPrefix}-exclude`} ariaLabel={name && `${pre}회차 번호에서 제외`} checked={value.excludeFromCount} onChange={(v) => set({ excludeFromCount: v })}>
          회차 번호에서 제외
        </Check>
        <Check id={`${idPrefix}-nodeduct`} ariaLabel={name && `${pre}잔여 회차 차감 안 함`} checked={value.noDeduct} onChange={(v) => set({ noDeduct: v })}>
          잔여 회차 차감 안 함
        </Check>
      </div>
    </div>
  )
}
