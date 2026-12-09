import { describe, expect, it } from 'vitest'
import { seedDatabase } from './seed'
import { migrate, SCHEMA_VERSION } from './migrate'
import type { Database } from '../domain/types'

describe('migrate', () => {
  it('seed 는 현재 버전', () => {
    expect(seedDatabase().settings.schemaVersion).toBe(SCHEMA_VERSION)
  })
  it('v1 → v2: 단체반 status 기본 active, 다른 데이터는 그대로', () => {
    const v2 = seedDatabase()
    const v1 = structuredClone(v2) as Database
    v1.settings.schemaVersion = 1
    for (const g of v1.groups) delete (g as Partial<typeof g>).status
    v1.students[0].name = '바뀐 이름' // 사용자가 바꾼 데이터 보존 확인
    const m = migrate(v1)!
    expect(m.settings.schemaVersion).toBe(2)
    expect(m.groups.every((g) => g.status === 'active')).toBe(true)
    expect(m.students[0].name).toBe('바뀐 이름')
  })
  it('더 새 버전은 null', () => {
    const db = seedDatabase()
    db.settings.schemaVersion = 99
    expect(migrate(db)).toBeNull()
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
