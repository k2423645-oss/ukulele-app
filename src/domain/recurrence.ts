// 반복 일정 펼치기 · 수정 범위 (SPEC 4.3, 5.3) — 프론트·Worker 공용 순수 함수
import { addDays, weekdayOf, weekStartMonday } from './date'
import type { Group, Session } from './types'

export const MAX_WEEKS = 26 // 반복은 최대 26주(반년)

export type RepeatKind = 'none' | 'weekly' | 'biweekly'

export interface RepeatRule {
  kind: RepeatKind
  weekdays: number[] // 0=일 … 6=토. 비어 있으면 시작일의 요일
  end: { type: 'until'; date: string } | { type: 'count'; count: number }
}

export interface ExpandResult {
  dates: string[]
  /** 26주 제한 때문에 요청보다 적게 만들어졌으면 true */
  truncated: boolean
}

/**
 * 시작일부터 반복 규칙에 맞는 날짜 목록.
 * - 격주: 시작일이 속한 주(월~일)를 0주차로 짝수 주만
 * - 종료: 종료일(포함) 또는 총 횟수
 * - 시작일부터 26주를 넘는 날짜는 만들지 않음
 */
export function expandDates(startDate: string, rule: RepeatRule): ExpandResult {
  if (rule.kind === 'none') return { dates: [startDate], truncated: false }
  const days = new Set(rule.weekdays.length ? rule.weekdays : [weekdayOf(startDate)])
  const limit = addDays(startDate, MAX_WEEKS * 7 - 1)
  const week0 = weekStartMonday(startDate)
  const wanted = rule.end.type === 'count' ? Math.max(0, Math.floor(rule.end.count)) : Infinity
  const until = rule.end.type === 'until' ? rule.end.date : limit
  const last = until < limit ? until : limit

  const dates: string[] = []
  for (let d = startDate; d <= last && dates.length < wanted; d = addDays(d, 1)) {
    if (!days.has(weekdayOf(d))) continue
    if (rule.kind === 'biweekly') {
      const weekIdx = Math.round((Date.parse(weekStartMonday(d)) - Date.parse(week0)) / (7 * 864e5))
      if (weekIdx % 2) continue
    }
    dates.push(d)
  }
  const truncated = rule.end.type === 'until' ? rule.end.date > limit : dates.length < wanted
  return { dates, truncated }
}

/** 일정 추가 시트 입력 */
export interface SessionDraft {
  /** individual: 학생마다 개인 수업 · together: 선택한 학생들이 함께 단체 수업 · group: 단체반 */
  mode: 'individual' | 'together' | 'group'
  studentIds: string[]
  groupId: string | null
  date: string
  start: string
  durationMin: number
  location: string
  memo: string
  repeat: RepeatRule
  makeupOf?: string | null
}

/**
 * 입력 → 개별 회차 일정 (반복은 생성 시 펼쳐 저장, SPEC 4.3).
 * 대상 묶음마다 seriesId 하나 (개인 수업 여러 명이면 학생별로 따로). 반복 없음이면 seriesId null.
 * 단체반은 생성 시점 명단을 펼쳐 저장.
 */
export function buildSessions(
  draft: SessionDraft,
  groups: readonly Group[],
  newId: () => string,
  newSeriesId: () => string,
): { sessions: Session[]; truncated: boolean } {
  const { dates, truncated } = expandDates(draft.date, draft.repeat)
  const bundles: Pick<Session, 'type' | 'groupId' | 'studentIds'>[] = []
  if (draft.mode === 'group') {
    const g = groups.find((x) => x.id === draft.groupId)
    if (g) bundles.push({ type: 'group', groupId: g.id, studentIds: [...g.studentIds] })
  } else if (draft.mode === 'together' && draft.studentIds.length > 1) {
    bundles.push({ type: 'group', groupId: null, studentIds: [...draft.studentIds] })
  } else {
    for (const id of draft.studentIds) bundles.push({ type: 'private', groupId: null, studentIds: [id] })
  }

  const sessions: Session[] = []
  for (const b of bundles) {
    const seriesId = draft.repeat.kind === 'none' ? null : newSeriesId()
    for (const date of dates) {
      sessions.push({
        id: newId(),
        date,
        start: draft.start,
        durationMin: draft.durationMin,
        ...b,
        seriesId,
        makeupOf: draft.makeupOf ?? null,
        location: draft.location,
        memo: draft.memo,
        state: 'scheduled',
      })
    }
  }
  return { sessions, truncated }
}

const toMin = (hm: string) => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3, 5))

export function overlaps(a: Session, b: Session): boolean {
  if (a.date !== b.date) return false
  const a0 = toMin(a.start)
  const b0 = toMin(b.start)
  return a0 < b0 + b.durationMin && b0 < a0 + a.durationMin
}

export interface Conflict {
  session: Session // 새 일정
  existing: Session
  studentId: string
}

/** 같은 학생 시간 겹침 (취소된 일정 제외) */
export function findConflicts(newSessions: readonly Session[], existing: readonly Session[]): Conflict[] {
  const out: Conflict[] = []
  for (const s of newSessions) {
    for (const e of existing) {
      if (e.id === s.id || e.state === 'cancelled' || !overlaps(s, e)) continue
      const shared = s.studentIds.find((id) => e.studentIds.includes(id))
      if (shared) out.push({ session: s, existing: e, studentId: shared })
    }
  }
  return out
}

export type Scope = 'one' | 'following' | 'series'

const key = (s: Session) => s.date + ' ' + s.start

/**
 * 수정·삭제 범위에 해당하는 일정.
 * - one: 이 일정만
 * - following: 같은 반복 묶음에서 이 일정과 그 이후
 * - series: 같은 반복 묶음 전체
 * 이미 처리한(완료·취소) 다른 회차는 기록 보호를 위해 범위에서 뺀다. 대상 일정 자체는 항상 포함.
 */
export function scopeTargets(sessions: readonly Session[], targetId: string, scope: Scope): Session[] {
  const t = sessions.find((s) => s.id === targetId)
  if (!t) return []
  if (scope === 'one' || !t.seriesId) return [t]
  return sessions.filter(
    (s) =>
      s.seriesId === t.seriesId &&
      (s.id === t.id || (s.state === 'scheduled' && (scope === 'series' || key(s) >= key(t)))),
  )
}
