import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react'

type Tone = 'ok' | 'error'
const Ctx = createContext<(msg: string, tone?: Tone) => void>(() => {})

/** 저장 결과 토스트 (SPEC 5.0) */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<{ msg: string; tone: Tone; key: number } | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const show = useCallback((msg: string, tone: Tone = 'ok') => {
    clearTimeout(timer.current)
    setToast({ msg, tone, key: Date.now() })
    timer.current = setTimeout(() => setToast(null), tone === 'error' ? 4000 : 2200)
  }, [])
  return (
    <Ctx.Provider value={show}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-24 z-[60] flex justify-center px-5">
        {toast && (
          <p
            key={toast.key}
            role={toast.tone === 'error' ? 'alert' : 'status'}
            className="flex max-w-[440px] items-start gap-2 rounded-2xl bg-text/90 px-4 py-3 text-sm font-medium text-white shadow-lg"
          >
            {toast.tone === 'error' && (
              <span aria-hidden className="mt-px flex size-4 shrink-0 items-center justify-center rounded-full bg-white text-[11px] font-bold text-text">!</span>
            )}
            {toast.msg}
          </p>
        )}
      </div>
    </Ctx.Provider>
  )
}

export const useToast = () => useContext(Ctx)
