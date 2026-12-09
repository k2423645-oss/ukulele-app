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
