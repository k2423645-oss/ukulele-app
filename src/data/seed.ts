// seed/*.json → Database (MockAdapter·테스트 공용). 가짜 샘플 데이터만.
import credits from '../../seed/credits.json'
import groups from '../../seed/groups.json'
import lessonLogs from '../../seed/lessonLogs.json'
import materials from '../../seed/materials.json'
import sessions from '../../seed/sessions.json'
import settings from '../../seed/settings.json'
import students from '../../seed/students.json'
import { normalizeLog } from '../domain/ops'
import { normalizeSettings } from '../domain/settings'
import type { Database, LessonLog, Settings } from '../domain/types'

/** 매번 새 복사본 (목업에서 수정해도 원본 모듈이 바뀌지 않도록) */
export function seedDatabase(): Database {
  return structuredClone({
    students,
    groups,
    sessions,
    lessonLogs: (lessonLogs as LessonLog[]).map(normalizeLog),
    credits,
    materials,
    settings: normalizeSettings(settings as Partial<Settings>),
  }) as Database
}
