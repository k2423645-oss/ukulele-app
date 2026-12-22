import { describe, expect, it } from 'vitest'
import { fileProblem, filterMaterials, formatBytes, isValidLinkUrl, linkLabel, MAX_FILE_BYTES, songToMaterial } from './materials'
import type { LegacySong, Material } from './types'

const m = (over: Partial<Material>): Material => ({
  id: 'mat_001',
  title: '자료',
  category: 'sheet',
  description: '',
  file: null,
  link: '',
  audience: { type: 'all', studentIds: [], groupIds: [] },
  date: '2026-12-01',
  ...over,
})

describe('filterMaterials — 분류 필터·검색, 최신순', () => {
  const list = [
    m({ id: 'mat_001', title: '소문의 낙원', category: 'sheet', date: '2026-12-01' }),
    m({ id: 'mat_002', title: 'C·G·Am·F', category: 'etc', date: '2026-12-08', description: '기본 4코드' }),
    m({ id: 'mat_003', title: '스트로크', category: 'etc', date: '2026-12-05', file: { id: 'f', url: 'https://drive.google.com/file/d/f/view', name: 'Strum Patterns.pdf', size: 1 } }),
  ]
  it('전체는 등록일 최신순', () => {
    expect(filterMaterials(list, 'all', '').map((x) => x.id)).toEqual(['mat_002', 'mat_003', 'mat_001'])
  })
  it('분류', () => {
    expect(filterMaterials(list, 'sheet', '').map((x) => x.id)).toEqual(['mat_001'])
    expect(filterMaterials(list, 'etc', '').map((x) => x.id)).toEqual(['mat_002', 'mat_003'])
  })
  it('검색: 제목·설명·파일 이름, 띄어쓰기·대소문자 무시', () => {
    expect(filterMaterials(list, 'all', '소문의낙원').map((x) => x.id)).toEqual(['mat_001'])
    expect(filterMaterials(list, 'all', '4코드').map((x) => x.id)).toEqual(['mat_002'])
    expect(filterMaterials(list, 'all', 'strum pat').map((x) => x.id)).toEqual(['mat_003'])
    expect(filterMaterials(list, 'sheet', '스트로크')).toEqual([])
  })
})

describe('파일 검사 (올리기 전)', () => {
  it('PDF 만, 10MB 까지, 빈 파일 거부', () => {
    expect(fileProblem({ name: 'a.pdf', type: 'application/pdf', size: 100 })).toBeNull()
    expect(fileProblem({ name: 'A.PDF', type: '', size: 100 })).toBeNull()
    expect(fileProblem({ name: 'a.png', type: 'image/png', size: 100 })).toBe('PDF 파일만 올릴 수 있어요.')
    expect(fileProblem({ name: 'a.pdf', type: 'application/pdf', size: MAX_FILE_BYTES })).toBeNull()
    expect(fileProblem({ name: 'a.pdf', type: 'application/pdf', size: 12.5 * 1024 * 1024 })).toBe('파일이 12.5MB예요. 10MB 까지 올릴 수 있어요.')
    expect(fileProblem({ name: 'a.pdf', type: 'application/pdf', size: 0 })).toMatch('빈 파일')
  })
  it('크기 표시', () => {
    expect(formatBytes(245760)).toBe('240KB')
    expect(formatBytes(1572864)).toBe('1.5MB')
    expect(formatBytes(10 * 1024 * 1024)).toBe('10MB')
    expect(formatBytes(500)).toBe('500B')
  })
})

describe('isValidLinkUrl / linkLabel', () => {
  it('https:// 만 허용', () => {
    expect(isValidLinkUrl('https://drive.google.com/x')).toBe(true)
    expect(isValidLinkUrl('http://drive.google.com/x')).toBe(false)
    expect(isValidLinkUrl('javascript:alert(1)')).toBe(false)
    expect(isValidLinkUrl('https://')).toBe(false)
  })
  it('이름이 없으면 도메인으로', () => {
    expect(linkLabel({ name: '', url: 'https://drive.google.com/file/d/x' })).toBe('Google Drive 링크')
    expect(linkLabel({ name: ' 타브 ', url: 'https://a.com' })).toBe('타브')
    expect(linkLabel({ url: 'https://www.example.com/a' })).toBe('example.com 링크')
  })
})

describe('songToMaterial — 숨겨 둔 레슨곡 → 자료실', () => {
  const song: LegacySong = {
    id: 'song_002',
    startDate: '2026-12-07',
    title: '오버 더 레인보우',
    artist: '예시',
    body: '2절까지',
    sheets: [
      { name: '악보', url: 'https://drive.google.com/file/d/a/view' },
      { name: '', url: 'https://drive.google.com/file/d/b/view' },
    ],
    videoUrl: 'https://youtu.be/x',
    audience: { type: 'selected', studentIds: ['s_001'], groupIds: ['g_001'] },
    pinned: true,
    createdAt: '2026-12-01T10:00:00',
  }
  it('첫 악보 링크 → 링크 칸, 나머지 링크·영상 → 설명, 분류 악보, 공개 대상·날짜 유지', () => {
    expect(songToMaterial(song)).toEqual({
      id: 'mat_002',
      title: '오버 더 레인보우',
      category: 'sheet',
      description: '아티스트: 예시\n2절까지\nGoogle Drive 링크: https://drive.google.com/file/d/b/view\n참고 영상: https://youtu.be/x',
      file: null,
      link: 'https://drive.google.com/file/d/a/view',
      audience: { type: 'selected', studentIds: ['s_001'], groupIds: ['g_001'] },
      date: '2026-12-07',
      createdAt: '2026-12-01T10:00:00',
    })
  })
  it('링크가 없으면 빈칸, https 가 아닌 첫 링크는 설명으로', () => {
    expect(songToMaterial({ ...song, sheets: [], videoUrl: '', artist: '', body: '' })).toMatchObject({ link: '', description: '' })
    const r = songToMaterial({ ...song, sheets: [{ name: '옛 링크', url: 'http://old.com/a' }], videoUrl: '' })
    expect(r.link).toBe('')
    expect(r.description).toContain('옛 링크: http://old.com/a')
  })
})

describe('분류 2개 (v6)', () => {
  it('악보·기타자료만, 옛 분류는 기타자료로', async () => {
    const { MATERIAL_CATEGORIES, CATEGORY_LABEL, normalizeCategory } = await import('./materials')
    expect(MATERIAL_CATEGORIES.map((c) => CATEGORY_LABEL[c])).toEqual(['악보', '기타자료'])
    expect(['sheet', 'chord', 'practice', 'etc', undefined, 'x'].map(normalizeCategory)).toEqual(['sheet', 'etc', 'etc', 'etc', 'etc', 'etc'])
  })
})
