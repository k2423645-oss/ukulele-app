import { describe, expect, it } from 'vitest'
import { LOCK_MS, MAX_FAILURES, emptyFailState, isLocked, recordFailure, type FailState } from './loginLimit'

describe('로그인 시도 제한', () => {
  it('4회 실패까지는 잠기지 않고 5회째 15분 잠금', () => {
    let s = emptyFailState()
    for (let i = 1; i < MAX_FAILURES; i++) {
      s = recordFailure(s, 0)
      expect(s.count).toBe(i)
      expect(isLocked(s, 0)).toBe(false)
    }
    s = recordFailure(s, 1000)
    expect(s.count).toBe(5)
    expect(isLocked(s, 1000)).toBe(true)
    expect(isLocked(s, 1000 + LOCK_MS - 1)).toBe(true)
    expect(isLocked(s, 1000 + LOCK_MS)).toBe(false)
  })
  it('잠금이 풀린 뒤 실패는 1부터 다시 센다', () => {
    let s: FailState = { count: 5, lockedUntil: 100 }
    s = recordFailure(s, 200)
    expect(s).toEqual({ count: 1, lockedUntil: null })
  })
})
