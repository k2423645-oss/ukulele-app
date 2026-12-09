// 저장된 데이터 스키마 올리기 (settings.schemaVersion). Worker도 data/*.json 을 읽을 때 같은 함수를 쓴다.
import type { Database, Group } from '../domain/types'

export const SCHEMA_VERSION = 2

/** 이전 버전 데이터를 현재 버전으로. 모르는(더 새) 버전이면 null */
export function migrate(raw: Database): Database | null {
  const db = structuredClone(raw)
  let v = db.settings?.schemaVersion ?? 1
  if (v > SCHEMA_VERSION) return null
  if (v === 1) {
    // v2: 단체반 "사용 안 함" 상태
    db.groups = db.groups.map((g) => ({ ...g, status: (g as Partial<Group>).status ?? 'active' }))
    v = 2
  }
  db.settings = { ...db.settings, schemaVersion: v }
  return db
}
