import { describe, expect, it } from 'vitest'
import students from '../../seed/students.json'
import type { Student } from './types'
import { canAccessPath, homePathFor, toStudentView } from './permissions'

describe('toStudentView', () => {
  it('memo·phone·guardianPhone·pin 을 제거한다', () => {
    const v = toStudentView((students as Student[])[0]) as Record<string, unknown>
    for (const k of ['memo', 'phone', 'guardianPhone', 'pin']) expect(k in v).toBe(false)
    expect(v.name).toBe('김하은')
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
