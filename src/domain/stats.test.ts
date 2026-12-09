import { describe, expect, it } from 'vitest'
import { seedDatabase } from '../data/seed'
import { monthStats, studentColor, todaysLessons, unprocessedSessions } from './stats'

const db = seedDatabase()

describe('관리자 홈 집계', () => {
  it('2026년 12월: 신규 0 · 수강중 2 · 완료 2 · 취소 1 (이관 기록·결석 제외)', () => {
    expect(monthStats(db, '2026-12-09')).toEqual({ newStudents: 0, activeStudents: 2, completed: 2, cancelled: 1 })
  })
  it('2026년 6월: 이준호 신규 등록', () => {
    expect(monthStats(db, '2026-06-15').newStudents).toBe(1)
  })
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
