import type { Settings } from './types'

/** SPEC 4.7 기본 설정 (seed·변환기 결과에 빠진 항목은 이 값으로 채운다) */
export const DEFAULT_SETTINGS: Settings = {
  appName: 'KIMSISO Ukulele', // DECISION: D4
  labels: { songs: '레슨곡' }, // DECISION: D4
  timezone: 'Asia/Seoul',
  defaultDurationMin: 50,
  lowRemainingThreshold: 1,
  // DECISION: D2 — SPEC 4.7 기본 차감 규칙, 단체 수업도 1회 차감
  deductRules: { completed: true, same_day_cancel: true, advance_cancel: false, no_show: true, makeup_done: true },
  schemaVersion: 6, // 2: groups.status · 3: students.pin 원문(암호화 파일 안) · 4: lessonLogs.label·excludeFromCount·noDeduct · 5: songs → materials(자료실) · 6: 자료실 분류 악보·기타자료 2개
}

/** 빠진 항목을 기본값으로 채운 설정 (labels·deductRules 는 항목별로) */
export function normalizeSettings(s: Partial<Settings> | undefined): Settings {
  return {
    ...DEFAULT_SETTINGS,
    ...s,
    labels: { ...DEFAULT_SETTINGS.labels, ...s?.labels },
    deductRules: { ...DEFAULT_SETTINGS.deductRules, ...s?.deductRules },
  }
}
