// 자료실 (SPEC 4.6·5.2·5.3·7.6) — 목록은 admin.enc, PDF 는 선생님 구글 드라이브(Apps Script)
import type { Audience, LegacySong, Material, MaterialCategory } from './types'

export const MATERIAL_CATEGORIES: readonly MaterialCategory[] = ['sheet', 'etc']

export const CATEGORY_LABEL: Record<MaterialCategory, string> = {
  sheet: '악보',
  etc: '기타자료',
}

/** PDF 1개 최대 크기 — Code.gs MAX_FILE_BYTES 와 같게 */
export const MAX_FILE_BYTES = 10 * 1024 * 1024

export const MATERIAL_LIMITS = { title: 60, description: 1000, link: 500 } as const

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

/** PDF 파일인지 (이름 .pdf 또는 형식 application/pdf) — 올리기 전에 앱에서 먼저 */
export function isPdfFile(f: { name: string; type: string }): boolean {
  return f.type === 'application/pdf' || /\.pdf$/i.test(f.name)
}

/** 올리기 전 검사 → 안내 문구, 괜찮으면 null */
export function fileProblem(f: { name: string; type: string; size: number }): string | null {
  if (!isPdfFile(f)) return 'PDF 파일만 올릴 수 있어요.'
  if (f.size > MAX_FILE_BYTES) return `파일이 ${formatBytes(f.size)}예요. 10MB 까지 올릴 수 있어요.`
  if (f.size === 0) return '빈 파일이에요. 다른 파일을 골라 주세요.'
  return null
}

/** 1234567 → "1.2MB", 2048 → "2KB" */
export function formatBytes(n: number): string {
  if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1).replace(/\.0$/, '')}MB`
  if (n >= 1024) return `${Math.round(n / 1024)}KB`
  return `${n}B`
}

/** 공개 대상인지: 전체 공개 · 본인 지정 · 본인 단체반 지정 */
export function visibleTo(audience: Audience, studentId: string, memberGroupIds: readonly string[]): boolean {
  if (audience.type === 'all') return true
  return audience.studentIds.includes(studentId) || audience.groupIds.some((g) => memberGroupIds.includes(g))
}

/** 목록 정렬: 등록일 최신순 → 만든 시각 최신순 */
export function sortMaterials(list: readonly Material[]): Material[] {
  return [...list].sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt ?? '').localeCompare(a.createdAt ?? '') || b.id.localeCompare(a.id))
}

/** 분류 필터 + 검색 (제목·설명·파일 이름, 띄어쓰기·대소문자 무시) */
export function filterMaterials(list: readonly Material[], category: MaterialCategory | 'all', query: string): Material[] {
  const norm = (s: string) => s.toLowerCase().replace(/\s+/g, '')
  const q = norm(query)
  return sortMaterials(list).filter(
    (m) => (category === 'all' || m.category === category) && (!q || norm(`${m.title} ${m.description} ${m.file?.name ?? ''}`).includes(q)),
  )
}

const DOMAIN_LABELS: [RegExp, string][] = [
  [/(^|\.)drive\.google\.com$/, 'Google Drive 링크'],
  [/(^|\.)docs\.google\.com$/, 'Google 문서 링크'],
  [/(^|\.)(youtube\.com|youtu\.be)$/, 'YouTube 링크'],
]

/** 링크 표시 이름 — 이름이 비어 있으면 도메인으로 */
export function linkLabel(link: { name?: string; url: string }): string {
  if (link.name?.trim()) return link.name.trim()
  try {
    const host = new URL(link.url).hostname.replace(/^www\./, '')
    return DOMAIN_LABELS.find(([re]) => re.test(host))?.[1] ?? `${host} 링크`
  } catch {
    return '링크'
  }
}

/**
 * 숨겨 둔 옛 레슨곡 → 자료실 항목 (schemaVersion 5 변환·옛 변환기 결과 가져오기).
 * - 첫 악보 링크 → 링크 칸, 나머지 악보 링크·참고 영상 → 설명 끝에 "이름: 주소" 줄로
 * - 아티스트는 설명 첫 줄, 분류는 악보, 등록일은 수업 날짜, 공개 대상 그대로 (상단 고정은 없어짐)
 */
export function songToMaterial(s: LegacySong): Material {
  const links = (s.sheets ?? []).filter((x) => x.url?.trim())
  const first = links.find((x) => isValidLinkUrl(x.url))
  const rest = links.filter((x) => x !== first)
  const description = [
    s.artist?.trim() ? `아티스트: ${s.artist.trim()}` : '',
    s.body?.trim() ?? '',
    ...rest.map((x) => `${linkLabel(x)}: ${x.url.trim()}`),
    s.videoUrl?.trim() ? `참고 영상: ${s.videoUrl.trim()}` : '',
  ]
    .filter(Boolean)
    .join('\n')
  return {
    id: s.id.startsWith('song_') ? `mat_${s.id.slice(5)}` : `mat_${s.id}`,
    title: s.title,
    category: 'sheet',
    description,
    file: null,
    link: first ? first.url.trim() : '',
    audience: s.audience ?? { type: 'all', studentIds: [], groupIds: [] },
    date: s.startDate,
    ...(s.createdAt ? { createdAt: s.createdAt } : {}),
    ...(s.updatedAt ? { updatedAt: s.updatedAt } : {}),
  }
}

/** 저장된 분류 맞추기 (v6): 악보가 아니면 전부 기타자료 — 예전 chord(코드표)·practice(연습자료)·etc(기타), 모르는 값 */
export const normalizeCategory = (c: unknown): MaterialCategory => (c === 'sheet' ? 'sheet' : 'etc')
