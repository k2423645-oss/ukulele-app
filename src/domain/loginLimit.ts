// 로그인 시도 제한 (SPEC 3.1) — Worker에서는 KV에 이 상태를 저장해 같은 함수를 쓴다.

export const MAX_FAILURES = 5
export const LOCK_MS = 15 * 60 * 1000

export interface FailState {
  count: number
  lockedUntil: number | null // epoch ms
}

export const emptyFailState = (): FailState => ({ count: 0, lockedUntil: null })

export function isLocked(state: FailState, now: number): boolean {
  return state.lockedUntil !== null && now < state.lockedUntil
}

/** 실패 1회 기록. 잠금이 풀린 뒤의 첫 실패는 1부터 다시 센다. */
export function recordFailure(state: FailState, now: number): FailState {
  const base = state.lockedUntil !== null && now >= state.lockedUntil ? emptyFailState() : state
  const count = base.count + 1
  return { count, lockedUntil: count >= MAX_FAILURES ? now + LOCK_MS : null }
}
