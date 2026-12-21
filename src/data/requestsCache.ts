// 신청곡 목록을 기기에 저장해 두기 (선생님 피드백: 탭을 열면 즉시 보여 주고 뒤에서 새로 받기)
// - 관리자: 전체 목록 → 신청곡 관리자 키로 암호화 (AES-GCM, 키 = SHA-256(용도 + 관리자 키)). 키가 바뀌면 못 읽고 버림.
// - 학생: 내 신청곡 → 이름과 함께 저장, 다른 이름이면 쓰지 않음. 로그아웃하면 지움.
import { decryptJson, encryptJson, toB64, type EncFile } from '../domain/crypto'
import type { SongRequest } from '../domain/requests'

export const ADMIN_CACHE_KEY = 'rq:all' // 관리자 기기 (암호화)
export const MINE_CACHE_KEY = 'rq:mine' // 학생 기기
const ADMIN_AAD = 'requests-cache'
const VERSION = 1

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

interface Saved<T> {
  v: number
  savedAt: number
  data: T
}

/** 신청곡 관리자 키(32자 임의 문자열) → AES 키. 키 자체가 충분히 길고 무작위라 느린 KDF 없이 해시 한 번 */
async function cacheKey(adminKey: string): Promise<string> {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`ukulele-requests-cache\n${adminKey}`))
  return toB64(new Uint8Array(h))
}

export async function saveAdminList(store: Store, adminKey: string, list: SongRequest[], now = Date.now()) {
  try {
    const saved: Saved<SongRequest[]> = { v: VERSION, savedAt: now, data: list }
    store.setItem(ADMIN_CACHE_KEY, JSON.stringify(await encryptJson(await cacheKey(adminKey), ADMIN_AAD, saved)))
  } catch {
    // 저장 공간이 꽉 찼으면 그냥 넘어감 (다음에 서버에서 받음)
  }
}

export async function loadAdminList(store: Store, adminKey: string): Promise<SongRequest[] | null> {
  const raw = store.getItem(ADMIN_CACHE_KEY)
  if (!raw) return null
  try {
    const saved = await decryptJson<Saved<SongRequest[]>>(await cacheKey(adminKey), ADMIN_AAD, JSON.parse(raw) as EncFile)
    return saved.v === VERSION && Array.isArray(saved.data) ? saved.data : null
  } catch {
    store.removeItem(ADMIN_CACHE_KEY) // 다른 키로 만든 것 — 못 읽으니 지운다
    return null
  }
}

export function saveMine(store: Store, student: string, list: SongRequest[], now = Date.now()) {
  try {
    const saved: Saved<{ student: string; items: SongRequest[] }> = { v: VERSION, savedAt: now, data: { student, items: list } }
    store.setItem(MINE_CACHE_KEY, JSON.stringify(saved))
  } catch {
    // 무시
  }
}

export function loadMine(store: Store, student: string): SongRequest[] | null {
  try {
    const saved = JSON.parse(store.getItem(MINE_CACHE_KEY) ?? 'null') as Saved<{ student: string; items: SongRequest[] }> | null
    if (!saved || saved.v !== VERSION || saved.data?.student !== student || !Array.isArray(saved.data.items)) return null
    return saved.data.items
  } catch {
    return null
  }
}

export function clearMine(store: Store) {
  store.removeItem(MINE_CACHE_KEY)
}
