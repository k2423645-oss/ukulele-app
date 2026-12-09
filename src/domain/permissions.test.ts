import { describe, expect, it } from 'vitest'
import { seedDatabase } from '../data/seed'
import { buildStudentBootstrap, canAccessPath, homePathFor, songVisibleTo, toStudentView } from './permissions'
import type { Song } from './types'

const db = seedDatabase()

describe('toStudentView', () => {
  it('memo·phone·guardianPhone·pin 을 제거한다', () => {
    const v = toStudentView(db.students[0]) as Record<string, unknown>
    for (const k of ['memo', 'phone', 'guardianPhone', 'pin']) expect(k in v).toBe(false)
    expect(v.name).toBe('김하은')
  })
})

describe('songVisibleTo', () => {
  const s = (audience: Song['audience']) => ({ audience }) as Song
  it('전체 / 본인 지정 / 본인 단체반 지정', () => {
    expect(songVisibleTo(s({ type: 'all', studentIds: [], groupIds: [] }), 's_002', [])).toBe(true)
    expect(songVisibleTo(s({ type: 'selected', studentIds: ['s_001'], groupIds: [] }), 's_001', [])).toBe(true)
    expect(songVisibleTo(s({ type: 'selected', studentIds: ['s_001'], groupIds: [] }), 's_002', [])).toBe(false)
    expect(songVisibleTo(s({ type: 'selected', studentIds: [], groupIds: ['g_001'] }), 's_003', ['g_001'])).toBe(true)
  })
})

describe('buildStudentBootstrap — 다른 학생 정보 노출 0건 (완료 기준 1)', () => {
  for (const me of db.students) {
    it(`${me.loginId}: 다른 학생의 이름·ID·비공개 메모가 응답에 없다`, () => {
      const b = buildStudentBootstrap(db, me.id)!
      const json = JSON.stringify(b)
      for (const other of db.students.filter((s) => s.id !== me.id)) {
        expect(json).not.toContain(`"${other.id}"`)
        // 동명이인(이준호 / 이준호2)은 내 이름과 같은 문자열이면 검사할 수 없으니 건너뛴다
        if (other.name !== me.name) expect(json).not.toContain(other.name)
        if (other.loginId !== me.name) expect(json).not.toContain(`"${other.loginId}"`)
      }
      for (const k of ['privateNote', '"pin"', '"phone"', '"guardianPhone"']) expect(json).not.toContain(k)
      expect(b.sessions.every((s) => s.studentIds.length === 1 && s.studentIds[0] === me.id)).toBe(true)
      expect(b.logs.every((l) => l.studentId === me.id)).toBe(true)
      expect(b.credits.every((c) => c.studentId === me.id)).toBe(true)
    })
  }

  it('토요 합주반 대상 레슨곡은 반 학생만 (완료 기준 8)', () => {
    const groupSong = db.songs.find((s) => s.audience.type === 'selected' && s.audience.groupIds.includes('g_001'))!
    const ids = (id: string) => buildStudentBootstrap(db, id)!.songs.map((s) => s.id)
    expect(ids('s_001')).toContain(groupSong.id)
    expect(ids('s_003')).toContain(groupSong.id)
    expect(ids('s_002')).not.toContain(groupSong.id)
  })

  it('없는 학생이면 null', () => {
    expect(buildStudentBootstrap(db, 's_999')).toBeNull()
  })
})

describe('역할별 경로', () => {
  it('첫 화면', () => {
    expect(homePathFor('admin')).toBe('/admin')
    expect(homePathFor('student')).toBe('/student')
  })
  it('학생은 관리자 경로 불가, 관리자는 학생 경로 불가', () => {
    expect(canAccessPath('student', '/admin/students')).toBe(false)
    expect(canAccessPath('admin', '/student')).toBe(false)
    expect(canAccessPath('student', '/student/songs')).toBe(true)
  })
})
