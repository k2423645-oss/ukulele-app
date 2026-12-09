import { weekStartMonday } from './date'
import type { Song } from './types'

export interface SongSections {
  thisWeek: Song[]
  past: Song[]
}

const byNewest = (a: Song, b: Song) =>
  b.startDate.localeCompare(a.startDate) || (b.createdAt ?? '').localeCompare(a.createdAt ?? '')

/**
 * 학생 화면의 레슨곡 구분 (SPEC 4.6·5.2).
 * - 이번 주: startDate가 오늘과 같은 주(월~일)이거나, 상단 고정(pinned)
 * - 지난 곡: 이전 주에 시작한 곡 (최신순)
 * - 다음 주 이후에 시작하는 곡은 아직 보여주지 않는다 (선생님이 미리 올려 둔 곡)
 */
export function partitionSongs(songs: readonly Song[], today: string): SongSections {
  const thisWeekStart = weekStartMonday(today)
  const started = songs.filter((s) => weekStartMonday(s.startDate) <= thisWeekStart)
  const thisWeek = started
    .filter((s) => s.pinned || weekStartMonday(s.startDate) === thisWeekStart)
    .sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || byNewest(a, b))
  const past = started.filter((s) => !thisWeek.includes(s)).sort(byNewest)
  return { thisWeek, past }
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
