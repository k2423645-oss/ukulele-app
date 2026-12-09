import { describe, expect, it } from 'vitest'
import { weekdayOf } from './date'
import { buildSessions, expandDates, findConflicts, MAX_WEEKS, scopeTargets, type SessionDraft } from './recurrence'
import type { Group, Session } from './types'

const TUE = 2
const THU = 4

describe('expandDates', () => {
  it('반복 없음 → 시작일 1건', () => {
    expect(expandDates('2026-12-15', { kind: 'none', weekdays: [], end: { type: 'count', count: 10 } })).toEqual({
      dates: ['2026-12-15'],
      truncated: false,
    })
  })

  it('완료 기준 4: 화·목, 12/15~2027/2/25 → 22건, 모두 화·목, 양 끝 포함', () => {
    const { dates, truncated } = expandDates('2026-12-15', {
      kind: 'weekly',
      weekdays: [TUE, THU],
      end: { type: 'until', date: '2027-02-25' },
    })
    expect(dates).toHaveLength(22)
    expect(truncated).toBe(false)
    expect(dates[0]).toBe('2026-12-15')
    expect(dates[1]).toBe('2026-12-17')
    expect(dates.at(-1)).toBe('2027-02-25')
    expect(dates.every((d) => [TUE, THU].includes(weekdayOf(d)))).toBe(true)
    expect(dates).toContain('2026-12-31') // 연도 경계 (목)
    expect(dates).toContain('2027-01-05') // 새해 첫 화요일
  })

  it('요일을 비우면 시작일의 요일', () => {
    const { dates } = expandDates('2026-12-15', { kind: 'weekly', weekdays: [], end: { type: 'count', count: 3 } })
    expect(dates).toEqual(['2026-12-15', '2026-12-22', '2026-12-29'])
  })

  it('시작일보다 앞선 요일은 다음 주부터 (목 시작, 화·목)', () => {
    const { dates } = expandDates('2026-12-17', { kind: 'weekly', weekdays: [TUE, THU], end: { type: 'count', count: 3 } })
    expect(dates).toEqual(['2026-12-17', '2026-12-22', '2026-12-24'])
  })

  it('격주: 시작 주부터 한 주 건너', () => {
    const { dates } = expandDates('2026-12-15', { kind: 'biweekly', weekdays: [TUE, THU], end: { type: 'count', count: 5 } })
    expect(dates).toEqual(['2026-12-15', '2026-12-17', '2026-12-29', '2026-12-31', '2027-01-12'])
  })

  it('격주 + 일요일: 월~일 주 기준 (12/20 일요일은 시작 주)', () => {
    const { dates } = expandDates('2026-12-15', { kind: 'biweekly', weekdays: [TUE, 0], end: { type: 'count', count: 4 } })
    expect(dates).toEqual(['2026-12-15', '2026-12-20', '2026-12-29', '2027-01-03'])
  })

  it(`최대 ${MAX_WEEKS}주: 넘는 요청은 잘리고 truncated`, () => {
    const byCount = expandDates('2026-12-15', { kind: 'weekly', weekdays: [TUE], end: { type: 'count', count: 40 } })
    expect(byCount.dates).toHaveLength(26)
    expect(byCount.truncated).toBe(true)
    const byUntil = expandDates('2026-12-15', { kind: 'weekly', weekdays: [TUE], end: { type: 'until', date: '2027-12-31' } })
    expect(byUntil.dates).toHaveLength(26)
    expect(byUntil.truncated).toBe(true)
    const exact = expandDates('2026-12-15', { kind: 'weekly', weekdays: [TUE], end: { type: 'count', count: 26 } })
    expect(exact.truncated).toBe(false)
  })

  it('종료일이 시작일보다 앞이면 0건', () => {
    expect(expandDates('2026-12-15', { kind: 'weekly', weekdays: [TUE], end: { type: 'until', date: '2026-12-01' } }).dates).toEqual([])
  })
})

const groups: Group[] = [{ id: 'g_001', name: '토요 합주반', studentIds: ['s_001', 's_003'], memo: '', status: 'active' }]
const draft = (over: Partial<SessionDraft>): SessionDraft => ({
  mode: 'individual',
  studentIds: ['s_001'],
  groupId: null,
  date: '2026-12-15',
  start: '16:00',
  durationMin: 50,
  location: '작업실',
  memo: '',
  repeat: { kind: 'weekly', weekdays: [TUE], end: { type: 'count', count: 2 } },
  ...over,
})
const gen = (p: string) => {
  let n = 0
  return () => `${p}${++n}`
}

describe('buildSessions', () => {
  it('개인 수업 여러 명 → 학생마다 개인 일정, 반복 묶음도 학생별', () => {
    const { sessions } = buildSessions(draft({ studentIds: ['s_001', 's_002'] }), groups, gen('ses_'), gen('series_'))
    expect(sessions).toHaveLength(4)
    expect(sessions.map((s) => [s.studentIds.join(), s.seriesId, s.type])).toEqual([
      ['s_001', 'series_1', 'private'],
      ['s_001', 'series_1', 'private'],
      ['s_002', 'series_2', 'private'],
      ['s_002', 'series_2', 'private'],
    ])
  })

  it('함께 단체 수업 → 한 일정에 여러 명, 반 없음', () => {
    const { sessions } = buildSessions(draft({ mode: 'together', studentIds: ['s_001', 's_002'] }), groups, gen('ses_'), gen('series_'))
    expect(sessions).toHaveLength(2)
    expect(sessions[0]).toMatchObject({ type: 'group', groupId: null, studentIds: ['s_001', 's_002'] })
  })

  it('단체반 → 생성 시점 명단을 펼쳐 저장', () => {
    const { sessions } = buildSessions(draft({ mode: 'group', groupId: 'g_001', studentIds: [] }), groups, gen('ses_'), gen('series_'))
    expect(sessions[0]).toMatchObject({ type: 'group', groupId: 'g_001', studentIds: ['s_001', 's_003'] })
    expect(sessions[0].studentIds).not.toBe(groups[0].studentIds)
  })

  it('반복 없음이면 seriesId null, 보강이면 makeupOf 연결', () => {
    const { sessions } = buildSessions(
      draft({ repeat: { kind: 'none', weekdays: [], end: { type: 'count', count: 1 } }, makeupOf: 'ses_9' }),
      groups,
      gen('ses_'),
      gen('series_'),
    )
    expect(sessions).toHaveLength(1)
    expect(sessions[0]).toMatchObject({ seriesId: null, makeupOf: 'ses_9', state: 'scheduled' })
  })
})

const S = (id: string, date: string, start: string, over: Partial<Session> = {}): Session => ({
  id,
  date,
  start,
  durationMin: 50,
  type: 'private',
  groupId: null,
  studentIds: ['s_001'],
  seriesId: 'A',
  location: '',
  memo: '',
  state: 'scheduled',
  ...over,
})

describe('findConflicts', () => {
  const existing = [S('e1', '2026-12-15', '16:00'), S('e2', '2026-12-15', '18:00', { state: 'cancelled' })]
  it('같은 학생, 같은 날 시간이 겹치면 경고', () => {
    expect(findConflicts([S('n1', '2026-12-15', '16:30')], existing)).toHaveLength(1)
  })
  it('끝나는 시각에 시작하면 안 겹침, 다른 학생·취소 일정은 무시', () => {
    expect(findConflicts([S('n1', '2026-12-15', '16:50')], existing)).toHaveLength(0)
    expect(findConflicts([S('n1', '2026-12-15', '16:00', { studentIds: ['s_002'] })], existing)).toHaveLength(0)
    expect(findConflicts([S('n1', '2026-12-15', '18:00')], existing)).toHaveLength(0)
  })
})

describe('scopeTargets — 수정 범위 (완료 기준 5)', () => {
  const series = [
    S('a1', '2026-12-01', '16:00', { state: 'done' }),
    S('a2', '2026-12-08', '16:00', { state: 'cancelled' }),
    S('a3', '2026-12-15', '16:00'),
    S('a4', '2026-12-22', '16:00'),
    S('a5', '2026-12-29', '16:00'),
    S('b1', '2026-12-22', '11:00', { seriesId: 'B' }),
    S('x1', '2026-12-23', '11:00', { seriesId: null }),
  ]
  const ids = (xs: Session[]) => xs.map((s) => s.id)

  it('이 일정만', () => {
    expect(ids(scopeTargets(series, 'a4', 'one'))).toEqual(['a4'])
  })
  it('이후 전체: 이 일정과 그 뒤의 예정 회차만', () => {
    expect(ids(scopeTargets(series, 'a4', 'following'))).toEqual(['a4', 'a5'])
  })
  it('반복 전체: 처리한 지난 회차(완료·취소)는 보호', () => {
    expect(ids(scopeTargets(series, 'a4', 'series'))).toEqual(['a3', 'a4', 'a5'])
  })
  it('처리한 회차를 직접 고르면 그 회차는 포함', () => {
    expect(ids(scopeTargets(series, 'a1', 'following'))).toEqual(['a1', 'a3', 'a4', 'a5'])
  })
  it('반복이 아닌 일정은 범위와 상관없이 1건', () => {
    expect(ids(scopeTargets(series, 'x1', 'series'))).toEqual(['x1'])
  })
  it('없는 id → 빈 목록', () => {
    expect(scopeTargets(series, 'zz', 'one')).toEqual([])
  })
})
