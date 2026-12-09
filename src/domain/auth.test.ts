import { describe, expect, it } from 'vitest'
import { looksLikeAdminId, normalizeLoginId, sameLoginId } from './auth'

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
