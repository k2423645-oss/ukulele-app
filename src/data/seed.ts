// seed/*.json → Database (MockAdapter·테스트 공용). 가짜 샘플 데이터만.
import credits from '../../seed/credits.json'
import groups from '../../seed/groups.json'
import lessonLogs from '../../seed/lessonLogs.json'
import sessions from '../../seed/sessions.json'
import settings from '../../seed/settings.json'
import songs from '../../seed/songs.json'
import students from '../../seed/students.json'
import type { Database, Settings } from '../domain/types'

export const DEFAULT_SETTINGS: Settings = {
  appName: 'KIMSISO Ukulele', // DECISION: D4
  labels: { songs: '레슨곡' }, // DECISION: D4
  timezone: 'Asia/Seoul',
  defaultDurationMin: 50,
  lowRemainingThreshold: 1,
  // DECISION: D2 — SPEC 4.7 기본 차감 규칙, 단체 수업도 1회 차감
  deductRules: { completed: true, same_day_cancel: true, advance_cancel: false, no_show: true, makeup_done: true },
  schemaVersion: 2, // 2: groups.status 추가
}

/** 매번 새 복사본 (목업에서 수정해도 원본 모듈이 바뀌지 않도록) */
export function seedDatabase(): Database {
  return structuredClone({
    students,
    groups,
    sessions,
    lessonLogs,
    credits,
    songs,
    settings: { ...DEFAULT_SETTINGS, ...settings, labels: { ...DEFAULT_SETTINGS.labels, ...(settings as Partial<Settings>).labels } },
  }) as Database
}
