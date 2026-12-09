import { describe, expect, it } from 'vitest'
import { isValidLinkUrl, lessonDateLabel, partitionSongs, sheetLabel, splitLinks } from './songs'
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

describe('partitionSongs — 오늘 2026-12-09(수), 이번 주 월요일 = 12/7', () => {
  const today = '2026-12-09'
  const songs = [
    song('this_mon', '2026-12-07'),
    song('today', '2026-12-09'),
    song('this_sun', '2026-12-13'),
    song('last_week', '2026-12-06'),
    song('old', '2026-11-02'),
    song('next_week', '2026-12-14'),
    song('far', '2027-01-05'),
    song('pinned_old', '2026-10-01', { pinned: true }),
  ]
  const r = partitionSongs(songs, today)
  const ids = (xs: Song[]) => xs.map((s) => s.id)

  it('모든 곡이 등록 즉시 어느 한 섹션에 보인다 (빠짐·중복 없음)', () => {
    const all = [...r.upcoming, ...r.thisWeek, ...r.past].map((s) => s.id).sort()
    expect(all).toEqual(songs.map((s) => s.id).sort())
  })
  it('다가오는 곡: 오늘보다 뒤, 가까운 날짜순 (같은 주 일요일 포함)', () => {
    expect(ids(r.upcoming)).toEqual(['this_sun', 'next_week', 'far'])
  })
  it('이번 주: 월요일~오늘 + 고정 (고정이 맨 위, 오늘 수업 곡 포함)', () => {
    expect(ids(r.thisWeek)).toEqual(['pinned_old', 'today', 'this_mon'])
  })
  it('지난 곡: 최신순', () => {
    expect(ids(r.past)).toEqual(['last_week', 'old'])
  })
  it('날짜가 지나면 다가오는 곡 → 이번 주 → 지난 곡으로 이동', () => {
    const r2 = partitionSongs(songs, '2026-12-14')
    expect(ids(r2.upcoming)).toEqual(['far'])
    expect(ids(r2.thisWeek)).toEqual(['pinned_old', 'next_week'])
    expect(r2.past[0].id).toBe('this_sun')
  })
  it('고정 곡도 날짜가 미래면 다가오는 곡', () => {
    const r3 = partitionSongs([song('p_future', '2026-12-20', { pinned: true })], today)
    expect(ids(r3.upcoming)).toEqual(['p_future'])
  })
})

describe('lessonDateLabel', () => {
  it('"M/D 수업용"', () => {
    expect(lessonDateLabel('2026-12-14')).toBe('12/14 수업용')
    expect(lessonDateLabel('2027-01-05')).toBe('1/5 수업용')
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
