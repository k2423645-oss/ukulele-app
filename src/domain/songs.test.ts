import { describe, expect, it } from 'vitest'
import { isValidLinkUrl, partitionSongs, sheetLabel, splitLinks } from './songs'
import type { Song } from './types'

const song = (id: string, startDate: string, extra: Partial<Song> = {}): Song => ({
  id,
  startDate,
  title: id,
  artist: '',
  body: '',
  sheets: [],
  videoUrl: '',
  audience: { type: 'all', studentIds: [], groupIds: [] },
  ...extra,
})

describe('partitionSongs — 오늘 2026-12-09(수), 이번 주 = 12/7(월)~12/13(일)', () => {
  const today = '2026-12-09'
  const songs = [
    song('this_mon', '2026-12-07'),
    song('this_sun', '2026-12-13'),
    song('last_week', '2026-12-06'),
    song('old', '2026-11-02'),
    song('next_week', '2026-12-14'),
    song('pinned_old', '2026-10-01', { pinned: true }),
  ]
  const r = partitionSongs(songs, today)

  it('이번 주: 같은 주 시작 + 고정 (고정이 맨 위)', () => {
    expect(r.thisWeek.map((s) => s.id)).toEqual(['pinned_old', 'this_sun', 'this_mon'])
  })
  it('지난 곡: 최신순', () => {
    expect(r.past.map((s) => s.id)).toEqual(['last_week', 'old'])
  })
  it('다음 주 곡은 아직 안 보임', () => {
    expect([...r.thisWeek, ...r.past].some((s) => s.id === 'next_week')).toBe(false)
  })
  it('주가 바뀌면 지난 곡으로 이동 (12/14 월요일)', () => {
    const r2 = partitionSongs(songs, '2026-12-14')
    expect(r2.thisWeek.map((s) => s.id)).toEqual(['pinned_old', 'next_week'])
    expect(r2.past[0].id).toBe('this_sun')
  })
})

describe('sheetLabel / isValidLinkUrl / splitLinks', () => {
  it('이름이 없으면 도메인으로 표시', () => {
    expect(sheetLabel({ name: '', url: 'https://drive.google.com/file/d/x/view' })).toBe('Google Drive 링크')
    expect(sheetLabel({ name: ' ', url: 'https://www.example.com/a.pdf' })).toBe('example.com 링크')
    expect(sheetLabel({ name: '타브', url: 'https://x.com' })).toBe('타브')
  })
  it('https:// 만 허용', () => {
    expect(isValidLinkUrl('https://drive.google.com/x')).toBe(true)
    expect(isValidLinkUrl('http://drive.google.com/x')).toBe(false)
    expect(isValidLinkUrl('drive.google.com/x')).toBe(false)
    expect(isValidLinkUrl('https://')).toBe(false)
  })
  it('본문의 https 주소를 링크로, 끝 구두점은 제외', () => {
    expect(splitLinks('참고: https://youtu.be/abc. 연습하기')).toEqual([
      { type: 'text', text: '참고: ' },
      { type: 'link', text: 'https://youtu.be/abc' },
      { type: 'text', text: '. 연습하기' },
    ])
    expect(splitLinks('링크 없음')).toEqual([{ type: 'text', text: '링크 없음' }])
  })
})
