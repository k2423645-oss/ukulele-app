import { describe, expect, it } from 'vitest'
import { seedDatabase } from '../data/seed'
import { computeCounts } from './counts'
import { OpError } from './errors'
import {
  addCredit,
  applyAttendance,
  batchSessions,
  createGroup,
  createSessions,
  createStudent,
  deleteGroup,
  deleteLog,
  deleteSessions,
  deleteStudent,
  groupHasLogs,
  pinFromPhones,
  resetAttendance,
  saveLog,
  saveMaterial,
  deleteMaterial,
  setGroupStatus,
  updateGroup,
  updateSessions,
  updateSettings,
  type MaterialInput,
  type StudentInput,
} from './ops'
import type { SessionDraft } from './recurrence'
import type { Database } from './types'

const NOW = '2026-12-09T10:00:00+09:00'
const base = () => seedDatabase()
const draft = (over: Partial<SessionDraft> = {}): SessionDraft => ({
  mode: 'individual',
  studentIds: ['s_002'],
  groupId: null,
  date: '2026-12-15',
  start: '16:00',
  durationMin: 50,
  location: '',
  memo: '',
  repeat: { kind: 'weekly', weekdays: [2, 4], end: { type: 'until', date: '2027-02-25' } },
  ...over,
})
const counts = (db: Database, id: string) =>
  computeCounts(db.students.find((s) => s.id === id)!, db.lessonLogs, db.credits, db.settings.deductRules)

describe('일정 생성', () => {
  it('완료 기준 4: 미리보기 건수 = 생성 건수 (22건), 새 id·series id 는 이어서', () => {
    const db0 = base()
    const { db, created } = createSessions(db0, draft())
    expect(created).toHaveLength(22)
    expect(db.sessions).toHaveLength(db0.sessions.length + 22)
    expect(created[0].id).toBe('ses_00015')
    expect(new Set(created.map((s) => s.seriesId))).toEqual(new Set(['series_003']))
    expect(db0.sessions).toHaveLength(base().sessions.length) // 원본 불변
  })
  it('대상이 없으면 거부', () => {
    expect(() => createSessions(base(), draft({ studentIds: [] }))).toThrow(OpError)
  })
})

describe('수정·삭제 범위 (완료 기준 5)', () => {
  const setup = () => createSessions(base(), draft({ repeat: { kind: 'weekly', weekdays: [2], end: { type: 'count', count: 5 } } }))

  it('"이 일정만" 시간 변경 → 나머지 불변', () => {
    const { db, created } = setup()
    const after = updateSessions(db, created[2].id, 'one', { start: '17:00' })
    const mine = after.sessions.filter((s) => s.seriesId === created[0].seriesId)
    expect(mine.map((s) => s.start)).toEqual(['16:00', '16:00', '17:00', '16:00', '16:00'])
  })
  it('"이후 전체" 삭제 → 그 날짜 이후만 삭제', () => {
    const { db, created } = setup()
    const after = deleteSessions(db, created[2].id, 'following')
    expect(after.sessions.filter((s) => s.seriesId === created[0].seriesId).map((s) => s.date)).toEqual(['2026-12-15', '2026-12-22'])
    expect(after.sessions.length).toBe(db.sessions.length - 3)
  })
  it('"반복 전체" 장소 변경', () => {
    const { db, created } = setup()
    const after = updateSessions(db, created[3].id, 'series', { location: '연습실 B' })
    expect(after.sessions.filter((s) => s.seriesId === created[0].seriesId).every((s) => s.location === '연습실 B')).toBe(true)
  })
  it('날짜 변경은 "이 일정만"으로만', () => {
    const { db, created } = setup()
    expect(() => updateSessions(db, created[0].id, 'following', { date: '2026-12-16' })).toThrow('이 일정만')
  })
  it('처리한 일정을 삭제해도 수업 기록은 남고 연결만 끊김', () => {
    const db = deleteSessions(base(), 'ses_00013', 'one')
    const log = db.lessonLogs.find((l) => l.id === 'log_00007')!
    expect(log.sessionId).toBeNull()
    expect(counts(db, 's_001')).toEqual(counts(base(), 's_001'))
  })
})

describe('일괄 선택', () => {
  it('날짜 이동(+n일) · 시간 변경 · 삭제', () => {
    const db0 = base()
    const moved = batchSessions(db0, ['ses_00001', 'ses_00002'], { op: 'move', days: 1 })
    expect(moved.sessions.find((s) => s.id === 'ses_00001')!.date).toBe('2026-12-16')
    expect(moved.sessions.find((s) => s.id === 'ses_00003')!.date).toBe('2026-12-29')
    const retimed = batchSessions(db0, ['ses_00001'], { op: 'retime', start: '18:30' })
    expect(retimed.sessions.find((s) => s.id === 'ses_00001')!.start).toBe('18:30')
    const deleted = batchSessions(db0, ['ses_00001', 'ses_00009'], { op: 'delete' })
    expect(deleted.sessions).toHaveLength(db0.sessions.length - 2)
  })
  it('지난 수업을 옮기면 연결된 기록 날짜도 같이', () => {
    const moved = batchSessions(base(), ['ses_00013'], { op: 'move', days: -1 })
    expect(moved.lessonLogs.find((l) => l.id === 'log_00007')!.date).toBe('2026-12-07')
  })
})

describe('수업 처리', () => {
  // 3명 단체반 수업 만들기
  const groupDb = () => {
    const db = base()
    db.groups[0].studentIds = ['s_001', 's_002', 's_003']
    return createSessions(db, draft({ mode: 'group', groupId: 'g_001', studentIds: [], repeat: { kind: 'none', weekdays: [], end: { type: 'count', count: 1 } } }))
  }
  const entry = (studentId: string, status: 'completed' | 'no_show' | 'advance_cancel' | 'same_day_cancel') => ({
    studentId,
    status,
    progress: '작은 별',
    comment: '',
    privateNote: '',
  })

  it('완료 기준 6: 3명 중 1명 결석 → 2명 수업 횟수 +1, 결석자는 차감 규칙대로', () => {
    const { db, created } = groupDb()
    const id = created[0].id
    const before = { a: counts(db, 's_001'), b: counts(db, 's_002'), c: counts(db, 's_003') }
    const after = applyAttendance(db, id, [entry('s_001', 'completed'), entry('s_002', 'completed'), entry('s_003', 'no_show')], NOW)
    expect(counts(after, 's_001').lessonCount).toBe(before.a.lessonCount + 1)
    expect(counts(after, 's_002').lessonCount).toBe(before.b.lessonCount + 1)
    expect(counts(after, 's_003').lessonCount).toBe(before.c.lessonCount)
    expect(counts(after, 's_003').remaining).toBe(before.c.remaining - 1) // 결석 = 차감 (기본값)
    // DECISION: D2 — 단체 수업도 1회 차감
    expect(counts(after, 's_001').remaining).toBe(before.a.remaining - 1)
    expect(after.sessions.find((s) => s.id === id)!.state).toBe('done')
    const noShowOff = { ...after, settings: { ...after.settings, deductRules: { ...after.settings.deductRules, no_show: false } } }
    // 결석 차감 OFF → 이번 결석과 seed의 기존 결석(12/5) 모두 차감 안 됨
    expect(counts(noShowOff, 's_003').remaining).toBe(before.c.remaining + 1)
  })

  it('다시 처리하면 기록을 새로 만들지 않고 수정', () => {
    const { db, created } = groupDb()
    const id = created[0].id
    const once = applyAttendance(db, id, [entry('s_001', 'completed')], NOW)
    const twice = applyAttendance(once, id, [entry('s_001', 'no_show')], NOW)
    const logs = twice.lessonLogs.filter((l) => l.sessionId === id)
    expect(logs).toHaveLength(1)
    expect(logs[0].status).toBe('no_show')
  })

  it('모두 취소면 일정 상태 cancelled, 처리 취소하면 기록 삭제 + 예정', () => {
    const db = applyAttendance(base(), 'ses_00009', [entry('s_002', 'advance_cancel')], NOW)
    expect(db.sessions.find((s) => s.id === 'ses_00009')!.state).toBe('cancelled')
    const reset = resetAttendance(db, 'ses_00009')
    expect(reset.sessions.find((s) => s.id === 'ses_00009')!.state).toBe('scheduled')
    expect(reset.lessonLogs.some((l) => l.sessionId === 'ses_00009')).toBe(false)
  })

  it('기록을 지워 일정에 남은 기록이 없으면 예정으로 되돌림', () => {
    const db = deleteLog(base(), 'log_00007')
    expect(db.sessions.find((s) => s.id === 'ses_00013')!.state).toBe('scheduled')
  })
})

describe('학생', () => {
  const input = (over: Partial<StudentInput> = {}): StudentInput => ({
    name: '박서연',
    loginId: '박서연',
    phone: '010-0000-0005',
    guardianPhone: '',
    gender: '여성',
    registeredAt: '2026-12-09',
    status: 'active',
    openingLessonCount: 0,
    openingRemaining: 8,
    memo: '',
    ...over,
  })

  it('추가: 다음 id, 동명이인 아이디 거부(공백·대소문자 무시)', () => {
    const { db, student } = createStudent(base(), input(), null, NOW)
    expect(student.id).toBe('s_004')
    expect(db.students).toHaveLength(4)
    expect(() => createStudent(db, input({ loginId: ' 박서연 ' }), null, NOW)).toThrow('이미 쓰는 아이디')
    expect(() => createStudent(db, input({ loginId: '' }), null, NOW)).toThrow(OpError)
  })

  it('비밀번호 원천: 연락처 → 보호자 연락처 뒤 4자리', () => {
    expect(pinFromPhones('010-0000-0001', '')).toBe('0001')
    expect(pinFromPhones('', '010-0000-0003')).toBe('0003')
    expect(pinFromPhones('***-****-0001', '')).toBe('0001') // 마스킹된 값도 뒤 4자리는 남아 있음
    expect(pinFromPhones('', '')).toBeNull()
  })

  it('삭제: 기록·충전·명단·일정에서 모두 제거, 빈 일정은 삭제', () => {
    const db = deleteStudent(base(), 's_001')
    const json = JSON.stringify(db)
    expect(json).not.toContain('"s_001"')
    expect(db.sessions.some((s) => s.id === 'ses_00001')).toBe(false) // 김하은 개인 수업
    expect(db.sessions.find((s) => s.id === 'ses_00005')!.studentIds).toEqual(['s_003']) // 합주반 수업은 남음
  })

  it('회차 충전 → 잔여 증가', () => {
    const db = addCredit(base(), { studentId: 's_002', date: '2026-12-09', count: 10, note: '' })
    expect(counts(db, 's_002').remaining).toBe(counts(base(), 's_002').remaining + 10)
    expect(() => addCredit(base(), { studentId: 's_002', date: '2026-12-09', count: 0, note: '' })).toThrow(OpError)
  })

  it('수동 기록 추가/수정 (일정 연결 없음)', () => {
    const add = saveLog(base(), null, { studentId: 's_002', date: '2026-12-02', status: 'completed', progress: ' 코드 C ', comment: '', privateNote: '' }, NOW)
    const log = add.lessonLogs.at(-1)!
    expect(log).toMatchObject({ id: 'log_00008', sessionId: null, progress: '코드 C', imported: false })
    const edited = saveLog(add, log.id, { ...log, status: 'no_show' }, NOW)
    expect(edited.lessonLogs.find((l) => l.id === log.id)!.status).toBe('no_show')
  })

  it('회차 표기·제외·차감 안 함 저장 (빠지면 기본값, 표기 앞뒤 공백 제거)', () => {
    const plain = saveLog(base(), null, { studentId: 's_002', date: '2026-12-02', status: 'completed', progress: '', comment: '', privateNote: '' }, NOW)
    expect(plain.lessonLogs.at(-1)).toMatchObject({ label: '', excludeFromCount: false, noDeduct: false })
    const trial = saveLog(
      base(),
      null,
      { studentId: 's_002', date: '2026-12-02', status: 'completed', progress: '', comment: '', privateNote: '', label: ' 체험 ', excludeFromCount: true, noDeduct: true },
      NOW,
    )
    expect(trial.lessonLogs.at(-1)).toMatchObject({ label: '체험', excludeFromCount: true, noDeduct: true })
    expect(counts(trial, 's_002')).toEqual(counts(base(), 's_002'))
  })

  it('수업 처리도 학생별로 회차 표기·제외·차감 안 함을 저장', () => {
    const id = base().sessions.find((s) => s.state === 'scheduled' && s.studentIds.length === 1)!.id
    const sid = base().sessions.find((s) => s.id === id)!.studentIds[0]
    const db = applyAttendance(base(), id, [{ studentId: sid, status: 'completed', progress: '', comment: '', privateNote: '', label: '체험', noDeduct: true }], NOW)
    expect(db.lessonLogs.find((l) => l.sessionId === id)).toMatchObject({ label: '체험', excludeFromCount: false, noDeduct: true })
  })
})

describe('자료실 · 설정', () => {
  const mat = (over: Partial<MaterialInput> = {}): MaterialInput => ({
    title: '새 자료',
    category: 'sheet',
    description: '',
    file: null,
    link: '',
    audience: { type: 'all', studentIds: [], groupIds: [] },
    date: '2026-12-14',
    ...over,
  })
  it('추가 → mat_ 번호, 앞뒤 공백 정리, 수정·삭제', () => {
    const { db, id } = saveMaterial(base(), null, mat({ title: ' 코드표 ', description: ' 설명 ', link: ' https://a.com/x ' }), NOW)
    expect(id).toMatch(/^mat_\d{3}$/)
    expect(db.materials.find((m) => m.id === id)).toMatchObject({ title: '코드표', description: '설명', link: 'https://a.com/x', createdAt: NOW })
    const file = { id: 'drv1', url: 'https://drive.google.com/file/d/drv1/view', name: 'a.pdf', size: 10 }
    const edited = saveMaterial(db, id, mat({ title: '코드표', category: 'etc', file }), NOW).db
    expect(() => saveMaterial(db, id, mat({ category: 'chord' as never }), NOW)).toThrow('분류를 골라 주세요.')
    expect(edited.materials.find((m) => m.id === id)).toMatchObject({ category: 'etc', file })
    expect(deleteMaterial(edited, id).materials.some((m) => m.id === id)).toBe(false)
  })
  it('제목 필수, 링크는 https:// 만, 분류·날짜 검사', () => {
    expect(() => saveMaterial(base(), null, mat({ title: '  ' }), NOW)).toThrow('제목을 입력해 주세요')
    expect(() => saveMaterial(base(), null, mat({ link: 'http://x.com' }), NOW)).toThrow('링크 주소를 확인해 주세요')
    expect(() => saveMaterial(base(), null, mat({ link: 'javascript:alert(1)' }), NOW)).toThrow('링크 주소를 확인해 주세요')
    expect(() => saveMaterial(base(), null, mat({ category: 'video' as never }), NOW)).toThrow('분류를 골라 주세요')
    expect(() => saveMaterial(base(), null, mat({ date: '12/14' }), NOW)).toThrow('등록일을 확인해 주세요')
    expect(() => saveMaterial(base(), null, mat({ file: { id: 'x', url: 'http://x', name: 'a.pdf', size: 1 } }), NOW)).toThrow(OpError)
  })
  it('선택 공개인데 대상이 없으면 거부, 전체 공개면 대상 명단 비움', () => {
    expect(() => saveMaterial(base(), null, mat({ audience: { type: 'selected', studentIds: [], groupIds: [] } }), NOW)).toThrow(OpError)
    const { db, id } = saveMaterial(base(), null, mat({ audience: { type: 'all', studentIds: ['s_001'], groupIds: [] } }), NOW)
    expect(db.materials.find((m) => m.id === id)!.audience.studentIds).toEqual([])
  })
  it('완료 기준 7: 당일 취소 차감 OFF → 잔여 즉시 재계산', () => {
    const db0 = base()
    const db = updateSettings(db0, { deductRules: { ...db0.settings.deductRules, same_day_cancel: false } })
    expect(counts(db, 's_001').remaining).toBe(counts(db0, 's_001').remaining + 1) // 12/1 당일 취소 1건
  })
})

describe('단체반', () => {
  const TODAY = '2026-12-09'
  const g = (over: Partial<{ name: string; studentIds: string[]; memo: string }> = {}) => ({
    name: '평일 저녁반',
    studentIds: ['s_001', 's_002'],
    memo: '',
    ...over,
  })

  it('추가: 다음 id·active, 이름 중복·빈 명단 거부', () => {
    const { db, group } = createGroup(base(), g())
    expect(group).toMatchObject({ id: 'g_002', status: 'active', studentIds: ['s_001', 's_002'] })
    expect(db.groups).toHaveLength(2)
    expect(() => createGroup(db, g({ name: ' 토요 합주반 ' }))).toThrow('이미 있는 반 이름')
    expect(() => createGroup(db, g({ name: '새 반', studentIds: [] }))).toThrow('한 명 이상')
  })

  it('명단 변경 + 이후 일정 반영: 오늘 포함 이후 미처리 일정만, 처리·지난 일정은 그대로', () => {
    const db0 = base()
    // 오늘(12/9) 미처리 합주반 일정 하나 추가 + 미래 일정 하나는 이미 처리된 상태로
    db0.sessions.push({ ...db0.sessions.find((s) => s.id === 'ses_00005')!, id: 'ses_today', date: TODAY })
    db0.sessions.find((s) => s.id === 'ses_00006')!.state = 'cancelled'
    const newRoster = ['s_001', 's_002', 's_003']
    const after = updateGroup(db0, 'g_001', g({ name: '토요 합주반', studentIds: newRoster }), true, TODAY)
    const roster = (id: string) => after.sessions.find((s) => s.id === id)!.studentIds
    expect(roster('ses_today')).toEqual(newRoster) // 오늘 포함
    expect(roster('ses_00005')).toEqual(newRoster) // 12/19 미처리
    expect(roster('ses_00007')).toEqual(newRoster)
    expect(roster('ses_00006')).toEqual(['s_001', 's_003']) // 처리한 일정은 그대로
    expect(roster('ses_00012')).toEqual(['s_001', 's_003']) // 지난(12/5) 일정 그대로
    expect(after.groups[0].studentIds).toEqual(newRoster)
  })

  it('명단 변경 + 반영 안 함: 일정은 모두 그대로', () => {
    const db0 = base()
    const after = updateGroup(db0, 'g_001', g({ name: '토요 합주반', studentIds: ['s_001'] }), false, TODAY)
    expect(after.groups[0].studentIds).toEqual(['s_001'])
    expect(after.sessions).toEqual(db0.sessions)
  })

  it('기록이 있는 반은 삭제 거부 → 사용 안 함, 사용 안 함 반으로는 일정 추가 거부', () => {
    const db0 = base()
    expect(groupHasLogs(db0, 'g_001')).toBe(true) // 12/5 합주 기록
    expect(() => deleteGroup(db0, 'g_001')).toThrow('사용 안 함')
    const off = setGroupStatus(db0, 'g_001', 'inactive')
    expect(off.groups[0].status).toBe('inactive')
    expect(() =>
      createSessions(off, draft({ mode: 'group', groupId: 'g_001', studentIds: [], repeat: { kind: 'none', weekdays: [], end: { type: 'count', count: 1 } } })),
    ).toThrow('사용 안 함')
  })

  it('기록이 없는 반 삭제: 그 반 일정·자료실 대상에서도 제거', () => {
    const { db: db1, group } = createGroup(base(), g())
    const { db: db2 } = createSessions(db1, draft({ mode: 'group', groupId: group.id, studentIds: [], repeat: { kind: 'none', weekdays: [], end: { type: 'count', count: 1 } } }))
    const { db: db3, id: matId } = saveMaterial(db2, null, {
      title: '반 자료', category: 'etc', description: '', file: null, link: '', date: '2026-12-14',
      audience: { type: 'selected', studentIds: ['s_002'], groupIds: [group.id] },
    }, NOW)
    const after = deleteGroup(db3, group.id)
    expect(after.groups.some((x) => x.id === group.id)).toBe(false)
    expect(after.sessions.some((s) => s.groupId === group.id)).toBe(false)
    expect(after.materials.find((m) => m.id === matId)!.audience.groupIds).toEqual([])
  })
})
