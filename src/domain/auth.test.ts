import { describe, expect, it } from 'vitest'
import students from '../../seed/students.json'
import type { Student } from './types'
import { hashPin, looksLikeAdminId, normalizeLoginId, sameLoginId, verifyPin } from './auth'

const seed = students as Student[]
const byLogin = (id: string) => seed.find((s) => s.loginId === id)!

describe('verifyPin — xlsx_to_json.py 해시 호환', () => {
  it('seed 김하은 / 5678 은 통과', async () => {
    expect(await verifyPin('5678', byLogin('김하은').pin)).toBe(true)
  })
  it('틀린 PIN은 거부', async () => {
    expect(await verifyPin('1234', byLogin('김하은').pin)).toBe(false)
  })
  it('보호자 연락처 뒤 4자리로 만든 PIN (이준호2 / 4321)', async () => {
    expect(await verifyPin('4321', byLogin('이준호2').pin)).toBe(true)
  })
  it('pin 이 없으면 항상 거부', async () => {
    expect(await verifyPin('0000', null)).toBe(false)
  })
  it('hashPin 으로 만든 해시를 다시 검증', async () => {
    const h = await hashPin('2468', 1000)
    expect(await verifyPin('2468', h)).toBe(true)
    expect(await verifyPin('2469', h)).toBe(false)
  })
})

describe('로그인 ID 정규화', () => {
  it('앞뒤 공백 제거, 대소문자 무시', () => {
    expect(normalizeLoginId('  Admin ')).toBe('admin')
    expect(sameLoginId(' 김하은', '김하은 ')).toBe(true)
    expect(sameLoginId('이준호', '이준호2')).toBe(false)
  })
  it('영문 ID만 관리자 키패드(일반)로 판단', () => {
    expect(looksLikeAdminId('admin')).toBe(true)
    expect(looksLikeAdminId('김하은')).toBe(false)
    expect(looksLikeAdminId('')).toBe(false)
  })
})
