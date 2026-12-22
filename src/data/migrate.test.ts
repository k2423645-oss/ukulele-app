import { describe, expect, it } from 'vitest'
import { seedDatabase } from './seed'
import { migrate, SCHEMA_VERSION } from './migrate'
import type { Database } from '../domain/types'

describe('migrate', () => {
  it('seed 는 현재 버전', () => {
    expect(seedDatabase().settings.schemaVersion).toBe(SCHEMA_VERSION)
  })
  it('v1 → 현재: 단체반 status 기본 active, 다른 데이터는 그대로', () => {
    const v2 = seedDatabase()
    const v1 = structuredClone(v2) as Database
    v1.settings.schemaVersion = 1
    for (const g of v1.groups) delete (g as Partial<typeof g>).status
    v1.students[0].name = '바뀐 이름' // 사용자가 바꾼 데이터 보존 확인
    const m = migrate(v1)!
    expect(m.settings.schemaVersion).toBe(SCHEMA_VERSION)
    expect(m.groups.every((g) => g.status === 'active')).toBe(true)
    expect(m.students[0].name).toBe('바뀐 이름')
  })
  it('더 새 버전은 null', () => {
    const db = seedDatabase()
    db.settings.schemaVersion = 99
    expect(migrate(db)).toBeNull()
  })
})

describe('v2 → v3: 학생 비밀번호 해시 → 원문', () => {
  it('해시는 되돌릴 수 없어 연락처(없으면 보호자) 뒤 4자리로, 원문이면 그대로, 번호가 없으면 null', () => {
    const v2 = seedDatabase() as Database
    v2.settings.schemaVersion = 2
    const hash = { algo: 'PBKDF2-SHA256', iter: 100000, salt: 'x', hash: 'y' }
    v2.students[0].pin = hash as never
    v2.students[1].pin = '9999'
    v2.students[2].pin = hash as never
    v2.students[2].phone = ''
    v2.students[2].guardianPhone = ''
    const m = migrate(v2)!
    expect(m.settings.schemaVersion).toBe(SCHEMA_VERSION)
    expect(m.students.map((s) => s.pin)).toEqual(['0001', '9999', null])
  })
})

describe('설정 빠진 항목 채우기', () => {
  it('labels·deductRules 일부가 없어도 기본값으로 채우고, 있는 값은 유지', () => {
    const db = seedDatabase()
    const raw = structuredClone(db) as Database
    // 변환기 이전 결과처럼 labels 없음 + 차감 규칙 일부만
    delete (raw.settings as Partial<typeof raw.settings>).labels
    raw.settings.deductRules = { same_day_cancel: false } as typeof raw.settings.deductRules
    raw.settings.appName = '내 앱'
    const m = migrate(raw)!
    expect(m.settings.labels).toEqual({ songs: '레슨곡' })
    expect(m.settings.deductRules).toEqual({ completed: true, same_day_cancel: false, advance_cancel: false, no_show: true, makeup_done: true })
    expect(m.settings.appName).toBe('내 앱')
  })
})

describe('v3 → v4: 수업 기록 회차 표기·제외·차감 안 함', () => {
  it('필드가 없는 기록은 기본값으로, 있는 값과 다른 내용은 그대로', () => {
    const v3 = seedDatabase() as Database
    v3.settings.schemaVersion = 3
    for (const l of v3.lessonLogs) {
      delete l.label
      delete l.excludeFromCount
      delete l.noDeduct
    }
    v3.lessonLogs[0].label = '체험'
    v3.lessonLogs[0].noDeduct = true
    const before = v3.lessonLogs.map((l) => l.comment)
    const m = migrate(v3)!
    expect(m.settings.schemaVersion).toBe(SCHEMA_VERSION)
    expect(m.lessonLogs[0]).toMatchObject({ label: '체험', excludeFromCount: false, noDeduct: true })
    expect(m.lessonLogs.slice(1).every((l) => l.label === '' && l.excludeFromCount === false && l.noDeduct === false)).toBe(true)
    expect(m.lessonLogs.map((l) => l.comment)).toEqual(before)
  })
})

describe('v4 → v5: 숨겨 둔 레슨곡 → 자료실', () => {
  it('songs 를 materials 로 옮기고 songs 는 없앰, 다른 데이터는 그대로', () => {
    const v4 = seedDatabase() as Database & { songs?: unknown[] }
    v4.settings.schemaVersion = 4
    v4.materials = undefined as never
    v4.songs = [
      {
        id: 'song_001', startDate: '2026-12-14', title: '소문의 낙원', artist: 'AKMU', body: '인트로',
        sheets: [{ name: '악보', url: 'https://drive.google.com/file/d/abc/view' }], videoUrl: '',
        audience: { type: 'selected', studentIds: ['s_001'], groupIds: [] },
      },
    ]
    const m = migrate(v4)!
    expect(m.settings.schemaVersion).toBe(SCHEMA_VERSION)
    expect('songs' in m).toBe(false)
    expect(m.materials).toEqual([
      expect.objectContaining({ id: 'mat_001', title: '소문의 낙원', category: 'sheet', link: 'https://drive.google.com/file/d/abc/view', file: null, date: '2026-12-14', audience: { type: 'selected', studentIds: ['s_001'], groupIds: [] } }),
    ])
    expect(m.students).toEqual(seedDatabase().students)
  })
  it('현재 버전이어도 옛 변환기 결과(songs)가 섞여 있으면 옮김', () => {
    const db = seedDatabase() as Database & { songs?: unknown[] }
    const before = db.materials.length
    db.songs = [{ id: 'song_050', startDate: '2026-12-01', title: '새 곡', artist: '', body: '', sheets: [], videoUrl: '', audience: { type: 'all', studentIds: [], groupIds: [] } }]
    const m = migrate(db)!
    expect(m.materials).toHaveLength(before + 1)
    expect('songs' in m).toBe(false)
  })
})

describe('v5 → v6: 자료실 분류 악보·기타자료 2개', () => {
  it('코드표·연습자료·기타 → 기타자료, 악보는 그대로, 다른 칸은 그대로', () => {
    const v5 = seedDatabase()
    v5.settings.schemaVersion = 5
    const base = v5.materials[0]
    v5.materials = (['sheet', 'chord', 'practice', 'etc'] as const).map((c, i) => ({ ...base, id: `mat_10${i}`, title: `자료 ${i}`, category: c as never }))
    const m = migrate(v5)!
    expect(m.settings.schemaVersion).toBe(6)
    expect(m.materials.map((x) => x.category)).toEqual(['sheet', 'etc', 'etc', 'etc'])
    expect(m.materials[1]).toEqual({ ...v5.materials[1], category: 'etc' })
  })
  it('현재 버전이어도 옛 분류가 섞인 materials.json 을 가져오면 기타자료로', () => {
    const db = seedDatabase()
    db.materials[0] = { ...db.materials[0], category: 'chord' as never }
    expect(migrate(db)!.materials[0].category).toBe('etc')
  })
})
