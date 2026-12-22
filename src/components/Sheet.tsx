import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react'

/**
 * 모바일 키보드가 올라오면 보이는 영역(visualViewport)만큼만 시트 바깥 틀을 잡는다.
 * fixed 요소는 키보드 뒤로 깔리기 때문에, 이렇게 해야 하단 저장 버튼과 입력 중인 칸이 가려지지 않는다.
 */
function useVisualViewportBox(open: boolean): CSSProperties | undefined {
  const [box, setBox] = useState<CSSProperties>()
  useEffect(() => {
    const vv = window.visualViewport
    if (!open || !vv) return
    const update = () => {
      const covered = window.innerHeight - vv.height - vv.offsetTop
      // 키보드가 없으면(가려진 높이 거의 0) 기본 inset-0 그대로
      setBox(covered > 1 || vv.offsetTop > 1 ? { top: vv.offsetTop, height: vv.height, bottom: 'auto' } : undefined)
      // 영역이 줄어들면 입력 중인 칸을 다시 보이게
      const el = document.activeElement as HTMLElement | null
      if (el && /^(TEXTAREA|INPUT|SELECT)$/.test(el.tagName)) requestAnimationFrame(() => el.scrollIntoView({ block: 'nearest' }))
    }
    update()
    vv.addEventListener('resize', update)
    vv.addEventListener('scroll', update)
    return () => {
      vv.removeEventListener('resize', update)
      vv.removeEventListener('scroll', update)
      setBox(undefined)
    }
  }, [open])
  return box
}
import { createPortal } from 'react-dom'
import type { Scope } from '../domain/recurrence'

/** 하단 시트 (모바일) — PC에서도 같은 폭으로 화면 아래에 붙는다 */
export function Sheet({
  open,
  onClose,
  title,
  children,
  footer,
}: {
  open: boolean
  onClose: () => void
  title: string
  children: ReactNode
  footer?: ReactNode
}) {
  const titleId = useId()
  const panel = useRef<HTMLDivElement>(null)
  const vvBox = useVisualViewportBox(open)
  // onClose 는 부모가 렌더할 때마다 새 함수일 수 있다(인라인 화살표·폼 안의 close).
  // 효과 의존성에 넣으면 글자 하나 칠 때마다 효과가 다시 돌아 패널로 포커스를 옮겨서
  // 입력칸 포커스가 풀리고 한글 조합이 "ㅇ ㅏ ㄱ"처럼 끊긴다 → ref 로 최신 값만 읽고, 열릴 때 한 번만 실행.
  const onCloseRef = useRef(onClose)
  useEffect(() => {
    onCloseRef.current = onClose
  })
  useEffect(() => {
    if (!open) return
    const prev = document.activeElement as HTMLElement | null
    panel.current?.focus()
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !e.isComposing && onCloseRef.current()
    document.addEventListener('keydown', onKey)
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = overflow
      prev?.focus?.()
    }
  }, [open])
  if (!open) return null
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center lg:items-center" style={vvBox} data-testid="sheet-frame">
      <div className="absolute inset-0 bg-black/40" onClick={onClose} aria-hidden />
      <div
        ref={panel}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative flex max-h-[92%] w-full max-w-[480px] flex-col rounded-t-[24px] bg-card outline-none lg:max-h-[85%] lg:max-w-[520px] lg:rounded-[24px] lg:shadow-2xl"
      >
        <div className="flex items-center justify-between px-5 pb-2 pt-4">
          <h2 id={titleId} className="text-lg font-bold">
            {title}
          </h2>
          <button type="button" onClick={onClose} aria-label="닫기" className="-mr-2 flex size-11 items-center justify-center text-2xl text-sub">
            ×
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 pb-4">{children}</div>
        {footer && <div className="border-t border-black/5 px-5 pb-[max(16px,env(safe-area-inset-bottom))] pt-3">{footer}</div>}
      </div>
    </div>,
    document.body,
  )
}

export const btn = {
  primary: 'h-13 min-h-12 w-full rounded-btn bg-primary px-4 font-semibold text-white active:brightness-95 disabled:opacity-50',
  secondary: 'h-13 min-h-12 w-full rounded-btn bg-bg px-4 font-semibold text-text active:brightness-95 disabled:opacity-50',
  danger: 'h-13 min-h-12 w-full rounded-btn bg-text px-4 font-semibold text-white active:brightness-95 disabled:opacity-50',
  small: 'min-h-10 rounded-xl bg-bg px-3 text-sm font-semibold text-text active:brightness-95 disabled:opacity-50',
  smallPrimary: 'min-h-10 rounded-xl bg-primary px-3 text-sm font-semibold text-white active:brightness-95 disabled:opacity-50',
}

/** 삭제 등 확인 시트 (SPEC 5.0: 삭제는 항상 확인) */
export function ConfirmSheet({
  open,
  onClose,
  title,
  message,
  confirmLabel,
  onConfirm,
  busy,
}: {
  open: boolean
  onClose: () => void
  title: string
  message: ReactNode
  confirmLabel: string
  onConfirm: () => void
  busy?: boolean
}) {
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={title}
      footer={
        <div className="grid grid-cols-2 gap-2">
          <button type="button" className={btn.secondary} onClick={onClose}>
            닫기
          </button>
          <button type="button" className={btn.danger} onClick={onConfirm} disabled={busy}>
            {busy ? '처리 중…' : confirmLabel}
          </button>
        </div>
      }
    >
      <div className="text-[15px] leading-relaxed text-text">{message}</div>
    </Sheet>
  )
}

export const SCOPE_LABEL: Record<Scope, string> = {
  one: '이 일정만',
  following: '이 일정 이후 반복 전체',
  series: '반복 전체',
}

/** 반복 일정 수정·삭제 범위 선택 시트 (SPEC 5.3) */
export function ScopeSheet({
  open,
  onClose,
  title,
  onPick,
  busy,
  danger = false,
  note,
}: {
  open: boolean
  onClose: () => void
  title: string
  onPick: (scope: Scope) => void
  busy?: boolean
  danger?: boolean
  note?: string
}) {
  return (
    <Sheet open={open} onClose={onClose} title={title}>
      {note && <p className="mb-3 text-sm text-sub">{note}</p>}
      <div className="space-y-2 pb-2">
        {(['one', 'following', 'series'] as const).map((s) => (
          <button key={s} type="button" disabled={busy} onClick={() => onPick(s)} className={danger && s !== 'one' ? btn.danger : btn.secondary}>
            {SCOPE_LABEL[s]}
          </button>
        ))}
        <p className="pt-1 text-xs text-sub">이미 처리한 지난 회차는 범위에 들어가지 않아요.</p>
      </div>
    </Sheet>
  )
}
