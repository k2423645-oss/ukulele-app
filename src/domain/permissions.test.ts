import { describe, expect, it } from 'vitest'
import { seedDatabase } from '../data/seed'
import { visibleTo } from './materials'
import { buildStudentBootstrap, canAccessPath, homePathFor, toStudentPublic } from './permissions'

const db = seedDatabase()

describe('toStudentPublic (SPEC 3.5)', () => {
  it('등록일·상태·회차 계산용 숫자만 — 이름·아이디·성별·연락처·메모·비밀번호 없음', () => {
    const v = toStudentPublic(db.students[0])
    expect(Object.keys(v).sort()).toEqual(['id', 'openingLessonCount', 'openingRemaining', 'registeredAt', 'status'])
  })
})

describe('학생 묶음에는 본인 이름·연락처·장소·메모도 없다 (SPEC 3.5)', () => {
  // 장소·메모가 있는 일정, 메모가 있는 충전을 일부러 넣어 확인
  const db2 = seedDatabase()
  db2.students[0].memo = '관리자만 보는 학생 메모'
  db2.sessions = db2.sessions.map((s) => ({ ...s, location: '비밀 장소', memo: '일정 메모' }))
  db2.credits = db2.credits.map((c) => ({ ...c, note: '충전 메모' }))
  db2.lessonLogs = db2.lessonLogs.map((l) => ({ ...l, privateNote: '비공개 메모' }))
  for (const me of db2.students) {
    it(`${me.loginId}`, () => {
      const json = JSON.stringify(buildStudentBootstrap(db2, me.id))
      for (const s of [me.name, `"${me.loginId}"`, '010-0000', '"phone"', '"guardianPhone"', '"gender"', '"pin"', '관리자만 보는', '비밀 장소', '일정 메모', '충전 메모', '비공개 메모', 'privateNote'])
        expect(json, `"${s}" 가 있으면 안 돼요`).not.toContain(s)
    })
  }
})

describe('visibleTo (자료실 공개 대상)', () => {
  const s = (a: Parameters<typeof visibleTo>[0]) => a
  it('전체 / 본인 지정 / 본인 단체반 지정', () => {
    expect(visibleTo(s({ type: 'all', studentIds: [], groupIds: [] }), 's_002', [])).toBe(true)
    expect(visibleTo(s({ type: 'selected', studentIds: ['s_001'], groupIds: [] }), 's_001', [])).toBe(true)
    expect(visibleTo(s({ type: 'selected', studentIds: ['s_001'], groupIds: [] }), 's_002', [])).toBe(false)
    expect(visibleTo(s({ type: 'selected', studentIds: [], groupIds: ['g_001'] }), 's_003', ['g_001'])).toBe(true)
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

  it('토요 합주반 대상 자료는 반 학생만, 학생 파일에는 대상 명단 없음 (완료 기준 8)', () => {
    const groupSong = db.materials.find((s) => s.audience.type === 'selected' && s.audience.groupIds.includes('g_001'))!
    const ids = (id: string) => buildStudentBootstrap(db, id)!.materials.map((s) => s.id)
    expect(buildStudentBootstrap(db, 's_001')!.materials.every((m) => !m.audience.studentIds.length && !m.audience.groupIds.length)).toBe(true)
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
