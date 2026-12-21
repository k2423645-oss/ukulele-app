import { describe, expect, it } from 'vitest'
import type { SongRequest } from '../domain/requests'
import { ADMIN_CACHE_KEY, clearMine, loadAdminList, loadMine, MINE_CACHE_KEY, saveAdminList, saveMine } from './requestsCache'

const memStore = () => {
  const m = new Map<string, string>()
  return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) }
}
const KEY = 'k'.repeat(32)
const row = (over: Partial<SongRequest> = {}): SongRequest => ({
  id: 'r1',
  date: '2026-12-21 10:00',
  student: '김하은',
  title: '소문의 낙원',
  artist: 'AKMU',
  link: '',
  status: '신청됨',
  comment: '좋아요',
  ...over,
})

describe('신청곡 기기 저장', () => {
  it('관리자: 관리자 키로 암호화 — 저장된 값에 이름·곡·한마디가 평문으로 없음, 같은 키로만 읽힘', async () => {
    const s = memStore()
    await saveAdminList(s, KEY, [row(), row({ id: 'r2', student: '이준호' })])
    const raw = s.m.get(ADMIN_CACHE_KEY)!
    for (const plain of ['김하은', '이준호', '소문의 낙원', 'AKMU', '좋아요', KEY]) expect(raw).not.toContain(plain)
    expect((await loadAdminList(s, KEY))?.map((r) => r.student)).toEqual(['김하은', '이준호'])
  })

  it('관리자: 다른 키면 못 읽고 지움', async () => {
    const s = memStore()
    await saveAdminList(s, KEY, [row()])
    expect(await loadAdminList(s, 'x'.repeat(32))).toBeNull()
    expect(s.m.has(ADMIN_CACHE_KEY)).toBe(false)
    expect(await loadAdminList(s, KEY)).toBeNull()
  })

  it('학생: 같은 이름일 때만 읽음, 지우기', () => {
    const s = memStore()
    saveMine(s, '김하은', [row()])
    expect(loadMine(s, '김하은')).toHaveLength(1)
    expect(loadMine(s, '이준호')).toBeNull()
    s.setItem(MINE_CACHE_KEY, '{깨짐')
    expect(loadMine(s, '김하은')).toBeNull()
    saveMine(s, '김하은', [])
    expect(loadMine(s, '김하은')).toEqual([])
    clearMine(s)
    expect(loadMine(s, '김하은')).toBeNull()
  })
})
