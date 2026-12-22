// 저장된 데이터 스키마 올리기 (settings.schemaVersion). Worker도 data/*.json 을 읽을 때 같은 함수를 쓴다.
import { normalizeLog, pinFromPhones } from '../domain/ops'
import { DEFAULT_SETTINGS, normalizeSettings } from '../domain/settings'
import { normalizeCategory, songToMaterial } from '../domain/materials'
import type { Database, Group, LegacySong, Material } from '../domain/types'

export const SCHEMA_VERSION = DEFAULT_SETTINGS.schemaVersion

/**
 * 이전 버전 데이터를 현재 버전으로. 모르는(더 새) 버전이면 null.
 * 버전과 상관없이 설정에 빠진 항목(예: 변환기 결과의 labels)은 기본값으로 채운다.
 */
export function migrate(raw: Database): Database | null {
  const db = structuredClone(raw)
  let v = db.settings?.schemaVersion ?? 1
  if (v > SCHEMA_VERSION) return null
  if (v === 1) {
    // v2: 단체반 "사용 안 함" 상태
    db.groups = db.groups.map((g) => ({ ...g, status: (g as Partial<Group>).status ?? 'active' }))
    v = 2
  }
  if (v === 2) {
    // v3: 학생 비밀번호 해시 → 원문 4자리 (암호화 파일 안에만). 해시에서는 원문을 되돌릴 수 없어 연락처 뒤 4자리로 다시 만든다
    db.students = db.students.map((s) => ({ ...s, pin: typeof s.pin === 'string' ? s.pin : pinFromPhones(s.phone, s.guardianPhone) }))
    v = 3
  }
  if (v === 3) {
    // v4: 수업 기록 회차 표기·회차 번호 제외·차감 안 함 (없으면 기본값)
    db.lessonLogs = db.lessonLogs.map(normalizeLog)
    v = 4
  }
  if (v === 4) v = 5 // v5: 숨겨 둔 레슨곡(songs) → 자료실(materials). 옮기기는 아래(버전과 상관없이)
  if (v === 5) v = 6 // v6: 자료실 분류 4개 → 악보·기타자료 2개 (코드표·연습자료·기타 → 기타자료). 맞추기는 아래(버전과 상관없이)
  // 옛 레슨곡이 있으면 자료실로 옮긴다 — 옛 변환기 결과(songs.json)를 가져올 때도
  const legacy = db as Database & { songs?: LegacySong[] }
  const materials: Material[] = Array.isArray(db.materials) ? db.materials : []
  if (Array.isArray(legacy.songs)) {
    const have = new Set(materials.map((m) => m.id))
    for (const s of legacy.songs) {
      const m = songToMaterial(s)
      if (!have.has(m.id)) materials.push(m)
    }
  }
  delete legacy.songs
  // 옛 분류(가져온 materials.json 포함)는 기타자료로
  db.materials = materials.map((m) => (m.category === normalizeCategory(m.category) ? m : { ...m, category: normalizeCategory(m.category) }))
  db.settings = { ...normalizeSettings(db.settings), schemaVersion: v }
  return db
}
