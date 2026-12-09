import { weekStartMonday } from './date'
import type { Song } from './types'

export interface SongSections {
  upcoming: Song[]
  thisWeek: Song[]
  past: Song[]
}

const byNewest = (a: Song, b: Song) =>
  b.startDate.localeCompare(a.startDate) || (b.createdAt ?? '').localeCompare(a.createdAt ?? '')
const byNearest = (a: Song, b: Song) =>
  a.startDate.localeCompare(b.startDate) || (a.createdAt ?? '').localeCompare(b.createdAt ?? '')

/**
 * 학생 화면의 레슨곡 구분 (SPEC 4.6·5.2). 레슨곡은 등록 즉시 모두 보이고,
 * startDate(수업 날짜)는 구분·정렬에만 쓴다.
 * - 다가오는 곡: startDate가 오늘보다 뒤 (가까운 날짜순)
 * - 이번 주: startDate가 이번 주 월요일~오늘, 또는 상단 고정(pinned, 고정이 맨 위)
 * - 지난 곡: 그 이전 (최신순)
 */
export function partitionSongs(songs: readonly Song[], today: string): SongSections {
  const thisWeekStart = weekStartMonday(today)
  const upcoming = songs.filter((s) => s.startDate > today).sort(byNearest)
  const rest = songs.filter((s) => s.startDate <= today)
  const thisWeek = rest
    .filter((s) => s.pinned || s.startDate >= thisWeekStart)
    .sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || byNewest(a, b))
  const past = rest.filter((s) => !thisWeek.includes(s)).sort(byNewest)
  return { upcoming, thisWeek, past }
}

/** 'YYYY-MM-DD' → "12/14 수업용" */
export function lessonDateLabel(ymd: string): string {
  const [, m, d] = ymd.split('-').map(Number)
  return `${m}/${d} 수업용`
}

const DOMAIN_LABELS: [RegExp, string][] = [
  [/(^|\.)drive\.google\.com$/, 'Google Drive 링크'],
  [/(^|\.)docs\.google\.com$/, 'Google 문서 링크'],
  [/(^|\.)(youtube\.com|youtu\.be)$/, 'YouTube 링크'],
]

/** 악보 링크 표시 이름 — 이름이 비어 있으면 도메인으로 (SPEC 6.2) */
export function sheetLabel(sheet: { name: string; url: string }): string {
  if (sheet.name.trim()) return sheet.name.trim()
  try {
    const host = new URL(sheet.url).hostname.replace(/^www\./, '')
    return DOMAIN_LABELS.find(([re]) => re.test(host))?.[1] ?? `${host} 링크`
  } catch {
    return '링크'
  }
}

/** 저장 가능한 링크인지 (https:// 로 시작하는 올바른 주소) — SPEC 6.2 */
export function isValidLinkUrl(url: string): boolean {
  if (!url.trim().startsWith('https://')) return false
  try {
    new URL(url.trim())
    return true
  } catch {
    return false
  }
}

export type TextSegment = { type: 'text'; text: string } | { type: 'link'; text: string }

/** 레슨곡 내용의 https 주소를 링크로 나눈다 (줄바꿈은 화면에서 whitespace-pre-line 으로 처리) */
export function splitLinks(text: string): TextSegment[] {
  const out: TextSegment[] = []
  const re = /https:\/\/[^\s<>"']+/g
  let last = 0
  for (const m of text.matchAll(re)) {
    let url = m[0]
    const trail = url.match(/[).,!?]+$/)?.[0] ?? '' // 문장 끝 구두점은 링크에서 제외
    url = url.slice(0, url.length - trail.length)
    if (m.index! > last) out.push({ type: 'text', text: text.slice(last, m.index) })
    out.push({ type: 'link', text: url })
    last = m.index! + url.length
  }
  if (last < text.length) out.push({ type: 'text', text: text.slice(last) })
  return out
}
