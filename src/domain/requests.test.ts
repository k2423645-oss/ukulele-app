import { describe, expect, it } from 'vitest'
import { newRequestsKey, requestInputProblem } from './requests'

describe('신청곡 입력 검사 (Code.gs 와 같은 규칙)', () => {
  const ok = { title: '소문의 낙원', artist: 'AKMU', link: 'https://youtu.be/abc' }
  it('정상 · 아티스트·링크는 비워도 됨', () => {
    expect(requestInputProblem(ok)).toBeNull()
    expect(requestInputProblem({ title: '곡', artist: '', link: '' })).toBeNull()
  })
  it('곡 필수, 글자 수, https 만', () => {
    expect(requestInputProblem({ ...ok, title: '  ' })).toBe('곡을 입력해 주세요.')
    expect(requestInputProblem({ ...ok, title: '가'.repeat(51) })).toMatch('50자')
    expect(requestInputProblem({ ...ok, artist: '가'.repeat(51) })).toMatch('50자')
    expect(requestInputProblem({ ...ok, link: 'https://a.com/' + 'x'.repeat(290) })).toMatch('300자')
    for (const link of ['http://youtu.be/abc', 'javascript:alert(1)', 'youtu.be/x', 'https://'])
      expect(requestInputProblem({ ...ok, link })).toMatch('https://')
  })
})

describe('신청곡 관리자 키', () => {
  it('32자 영문·숫자, 매번 다름', () => {
    const a = newRequestsKey()
    expect(a).toMatch(/^[A-Za-z0-9]{32}$/)
    expect(newRequestsKey()).not.toBe(a)
  })
})
