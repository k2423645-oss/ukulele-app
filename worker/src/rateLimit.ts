// 로그인 시도 제한 (SPEC 3.1) — Workers KV
// - 같은 아이디 5회 실패 → 15분 잠금 (src/domain/loginLimit.ts 공용 규칙)
// - 같은 IP 1시간 30회 실패 → 1시간 차단
import { normalizeLoginId } from '../../src/domain/auth'
import { emptyFailState, isLocked, LOCK_MS, recordFailure, type FailState } from '../../src/domain/loginLimit'

export const IP_MAX_FAILURES = 30
export const IP_WINDOW_MS = 60 * 60 * 1000
export const IP_BLOCK_MS = 60 * 60 * 1000

interface IpState {
  count: number
  windowStart: number
  blockedUntil: number | null
}

const idKey = (loginId: string) => `fail:${normalizeLoginId(loginId)}`
const ipKey = (ip: string) => `ipfail:${ip}`
const ttl = (ms: number) => Math.max(60, Math.ceil(ms / 1000)) // KV 최소 60초

async function read<T>(kv: KVNamespace, key: string): Promise<T | null> {
  return (await kv.get(key, 'json')) as T | null
}

export async function idState(kv: KVNamespace, loginId: string): Promise<FailState> {
  return (await read<FailState>(kv, idKey(loginId))) ?? emptyFailState()
}

export function ipBlocked(s: IpState | null, now: number) {
  return !!s?.blockedUntil && now < s.blockedUntil
}

export async function ipState(kv: KVNamespace, ip: string) {
  return read<IpState>(kv, ipKey(ip))
}

/** 실패 기록 → 갱신된 아이디 상태 */
export async function recordLoginFailure(kv: KVNamespace, loginId: string, ip: string, now: number): Promise<FailState> {
  const next = recordFailure(await idState(kv, loginId), now)
  await kv.put(idKey(loginId), JSON.stringify(next), { expirationTtl: ttl(isLocked(next, now) ? LOCK_MS : IP_WINDOW_MS) })

  const cur = await ipState(kv, ip)
  const fresh = !cur || now - cur.windowStart >= IP_WINDOW_MS
  const ipNext: IpState = fresh ? { count: 1, windowStart: now, blockedUntil: null } : { ...cur, count: cur.count + 1 }
  if (ipNext.count >= IP_MAX_FAILURES) ipNext.blockedUntil = now + IP_BLOCK_MS
  await kv.put(ipKey(ip), JSON.stringify(ipNext), { expirationTtl: ttl(ipNext.blockedUntil ? IP_BLOCK_MS : IP_WINDOW_MS) })
  return next
}

export async function clearLoginFailures(kv: KVNamespace, loginId: string) {
  await kv.delete(idKey(loginId))
}

export { isLocked }
