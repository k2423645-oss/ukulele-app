import { useId, useLayoutEffect, useRef, type ReactNode, type TextareaHTMLAttributes } from 'react'

export const inputCls =
  'h-12 w-full rounded-xl bg-bg px-3.5 text-base outline-none ring-primary focus:ring-2 disabled:opacity-50'
export const textareaCls = 'w-full rounded-xl bg-bg px-3.5 py-3 text-base outline-none ring-primary focus:ring-2'

/**
 * 내용에 따라 높이가 늘어나는 여러 줄 입력 (기본 minRows 줄).
 * 카톡에서 복사한 줄바꿈·이모지·번호 목록을 그대로 받는다.
 */
export function AutoTextarea({
  minRows = 8,
  value,
  className = '',
  ...rest
}: Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'rows' | 'value'> & { minRows?: number; value: string }) {
  const ref = useRef<HTMLTextAreaElement>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto' // rows 기준 최소 높이로 되돌린 뒤
    el.style.height = `${el.scrollHeight}px` // 내용만큼 늘린다
  }, [value])
  return <textarea ref={ref} rows={minRows} value={value} className={`${className} resize-none overflow-hidden`} {...rest} />
}

/** 라벨 + 입력 (라벨은 첫 입력 요소에 연결) */
export function Field({
  label,
  hint,
  children,
  htmlFor,
}: {
  label: string
  hint?: ReactNode
  children: ReactNode
  htmlFor?: string
}) {
  return (
    <div className="field mt-4 first:mt-0">
      <label htmlFor={htmlFor} className="mb-1.5 block text-sm font-medium text-sub">
        {label}
      </label>
      {children}
      {hint && <p className="mt-1.5 text-xs leading-relaxed text-sub">{hint}</p>}
    </div>
  )
}

/** id 를 만들어 Field 와 입력을 연결해 주는 헬퍼 */
export function useFieldId() {
  return useId()
}

export function Segmented<T extends string>({
  value,
  onChange,
  options,
  label,
}: {
  value: T
  onChange: (v: T) => void
  options: { value: T; label: string }[]
  label: string
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex rounded-xl bg-bg p-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={`min-h-10 flex-1 rounded-lg px-2 text-sm font-semibold ${value === o.value ? 'bg-card text-text shadow-sm' : 'text-sub'}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

/** 여러 개 고르는 칩 */
export function Chip({
  selected,
  onClick,
  children,
  color,
}: {
  selected: boolean
  onClick: () => void
  children: ReactNode
  color?: string
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={`inline-flex min-h-10 items-center gap-1.5 rounded-full px-3.5 text-sm font-medium ${
        selected ? 'bg-primary text-white' : 'bg-bg text-text'
      }`}
    >
      {color && <span aria-hidden className="size-2.5 rounded-full" style={{ background: selected ? '#fff' : color }} />}
      {children}
    </button>
  )
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative h-8 w-13 shrink-0 rounded-full transition-colors ${checked ? 'bg-primary' : 'bg-[#D1D6DB]'}`}
    >
      <span className={`absolute top-1 size-6 rounded-full bg-white shadow transition-[left] ${checked ? 'left-6' : 'left-1'}`} />
    </button>
  )
}
