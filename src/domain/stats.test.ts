import { describe, expect, it } from 'vitest'
import { seedDatabase } from '../data/seed'
import { applyAttendance, createSessions, saveLog } from './ops'
import { monthCounts, monthReport, studentColor, todaysLessons, unprocessedSessions } from './stats'

const db = seedDatabase()

describe('관리자 홈 집계', () => {
  it('오늘의 레슨: 12/10 김하은 17:00 1건, 처리 0', () => {
    const r = todaysLessons(db.sessions, '2026-12-10')
    expect(r.list.map((s) => s.id)).toEqual(['ses_00014'])
    expect(r.processed).toBe(0)
  })
  it('처리하지 않은 지난 수업: 끝나는 시각 기준', () => {
    expect(unprocessedSessions(db.sessions, { date: '2026-12-10', time: '17:49' })).toHaveLength(0)
    expect(unprocessedSessions(db.sessions, { date: '2026-12-10', time: '17:50' }).map((s) => s.id)).toEqual(['ses_00014'])
    expect(unprocessedSessions(db.sessions, { date: '2026-12-16', time: '00:00' }).map((s) => s.id)).toEqual(['ses_00014', 'ses_00001'])
  })
  it('학생 색: 지정색 우선, 없으면 id로 항상 같은 색', () => {
    expect(studentColor({ id: 's_001', color: '#123456' })).toBe('#123456')
    expect(studentColor({ id: 's_002' })).toBe(studentColor({ id: 's_002' }))
  })
})

describe('월간 현황 monthReport (SPEC 5.3)', () => {
  const ids = (xs: { student: { id: string } }[]) => xs.map((x) => x.student.id)

  it('카드 숫자 = 목록 길이 (여러 달)', () => {
    for (const ym of ['2026-06', '2026-10', '2026-11', '2026-12', '2027-01', '2027-02']) {
      const r = monthReport(db, ym)
      expect(monthCounts(r)).toEqual({
        newStudents: r.newStudents.length,
        lessonMembers: r.lessonMembers.length,
        completed: r.completed.length,
        cancelled: r.cancelled.length,
      })
      expect(r.completedByStudent.reduce((n, x) => n + x.count, 0)).toBe(r.completed.length)
    }
  })

  it('2026년 12월: 신규 0 · 레슨 회원 2 · 완료 2 · 취소 2(결석 포함)', () => {
    expect(monthCounts(monthReport(db, '2026-12'))).toEqual({ newStudents: 0, lessonMembers: 2, completed: 2, cancelled: 2 })
  })

  it('신규 등록: 등록일이 해당 월 (6월 이준호, 잔여 함께)', () => {
    const r = monthReport(db, '2026-06')
    expect(r.newStudents.map((x) => [x.student.loginId, x.remaining])).toEqual([['이준호', 4]])
  })

  it('레슨 회원: 이번 달 일정 있는 수강중 학생만, 휴강 제외, 잔여 적은 순, 완료/예정(취소 일정 제외)', () => {
    const r = monthReport(db, '2026-12')
    // 이준호2(휴강)는 12월 합주반 일정이 있어도 제외
    expect(ids(r.lessonMembers)).toEqual(['s_002', 's_001']) // 잔여 4 → 11
    const kim = r.lessonMembers.find((x) => x.student.id === 's_001')!
    // 12월 김하은 일정: 12/1(취소) 제외 → 12/5·8·10·15·19·22·29 = 7, 완료 처리 12/5·8 = 2
    expect([kim.done, kim.planned, kim.remaining, kim.low]).toEqual([2, 7, 11, false])
    const lee = r.lessonMembers.find((x) => x.student.id === 's_002')!
    expect([lee.done, lee.planned]).toEqual([0, 1])
  })

  it('레슨 회원: 일정이 취소된 것뿐이면 제외, 종료 학생 제외', () => {
    const db2 = seedDatabase()
    db2.students.find((s) => s.id === 's_002')!.status = 'ended'
    expect(ids(monthReport(db2, '2026-12').lessonMembers)).toEqual(['s_001'])
    const db3 = seedDatabase()
    db3.sessions.find((s) => s.id === 'ses_00009')!.state = 'cancelled' // 이준호의 12월 유일한 일정
    expect(ids(monthReport(db3, '2026-12').lessonMembers)).toEqual(['s_001'])
  })

  it('레슨 완료: 날짜순, 이관 기록 제외, 수동 기록 포함, 학생별 요약', () => {
    const r = monthReport(db, '2026-12')
    expect(r.completed.map((x) => x.log.date)).toEqual(['2026-12-05', '2026-12-08'])
    expect(r.completedByStudent.map((x) => [x.student.id, x.count])).toEqual([['s_001', 2]])
    // 10월: 김하은 10/27 기록은 이관 기록이라 0
    expect(monthReport(db, '2026-10').completed).toEqual([])
    const withManual = saveLog(db, null, { studentId: 's_002', date: '2026-12-03', status: 'makeup_done', progress: '', comment: '', privateNote: '' }, '2026-12-09T10:00:00+09:00')
    const r2 = monthReport(withManual, '2026-12')
    expect(r2.completed.map((x) => [x.log.date, x.student.id])).toEqual([['2026-12-03', 's_002'], ['2026-12-05', 's_001'], ['2026-12-08', 's_001']])
    expect(r2.completedByStudent.map((x) => [x.student.id, x.count])).toEqual([['s_001', 2], ['s_002', 1]])
  })

  it('취소: 당일·사전 취소·결석, 차감 여부는 설정대로, 보강 일정 연결', () => {
    const r = monthReport(db, '2026-12')
    expect(r.cancelled.map((x) => [x.log.date, x.student.id, x.log.status, x.deducted, x.makeup])).toEqual([
      ['2026-12-01', 's_001', 'same_day_cancel', true, null],
      ['2026-12-05', 's_003', 'no_show', true, null],
    ])
    // 12/10 김하은 사전 취소 → 보강 12/12 연결
    const NOW = '2026-12-09T10:00:00+09:00'
    let db2 = applyAttendance(db, 'ses_00014', [{ studentId: 's_001', status: 'advance_cancel', progress: '', comment: '', privateNote: '' }], NOW)
    db2 = createSessions(db2, {
      mode: 'individual', studentIds: ['s_001'], groupId: null, date: '2026-12-12', start: '14:00', durationMin: 50, location: '', memo: '',
      repeat: { kind: 'none', weekdays: [], end: { type: 'count', count: 1 } }, makeupOf: 'ses_00014',
    }).db
    const c = monthReport(db2, '2026-12').cancelled.find((x) => x.log.sessionId === 'ses_00014')!
    expect(c.deducted).toBe(false) // 사전 취소 = 차감 안 함 (기본값)
    expect(c.makeup?.date).toBe('2026-12-12')
  })
})
