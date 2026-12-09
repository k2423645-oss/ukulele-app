import { useEffect, useState } from 'react'

/** CSS 미디어 쿼리 일치 여부 (화면 폭이 바뀌면 다시 그림) */
export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches)
  useEffect(() => {
    const mq = window.matchMedia(query)
    const on = () => setMatches(mq.matches)
    on()
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [query])
  return matches
}

/** SPEC 5.0: PC(≥1024px) — Tailwind lg 와 같은 기준 */
export const useIsDesktop = () => useMediaQuery('(min-width: 1024px)')
