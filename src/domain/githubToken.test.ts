import { describe, expect, it } from 'vitest'
import { OpError } from './errors'
import { cleanGithubToken, connectionMessage, githubTokenProblem } from './githubToken'

const T = 'github_pat_11ABCDEFG0123456789_abcdefghijklmnopqrstuvwxyz'

describe('GitHub 토큰 붙여 넣기 검사', () => {
  it('앞뒤 공백·줄바꿈은 지우고 통과', () => {
    expect(cleanGithubToken(`  ${T}\n`)).toBe(T)
    expect(cleanGithubToken('ghp_abcdefghijklmnopqrstuvwxyz0123456789')).toMatch(/^ghp_/)
    expect(githubTokenProblem(T)).toBeNull()
  })
  it('한글·가운데 띄어쓰기·전각 문자 → 분명한 안내 (인터넷 오류로 보이지 않게)', () => {
    for (const bad of [`토큰 ${T}`, `${T.slice(0, 20)} ${T.slice(20)}`, T.replace('_', '＿')]) {
      expect(() => cleanGithubToken(bad)).toThrow(OpError)
      expect(githubTokenProblem(bad)).toContain('쓸 수 없는 글자')
    }
  })
  it('빈 값·너무 짧은 값', () => {
    expect(githubTokenProblem('   ')).toContain('입력해 주세요')
    expect(githubTokenProblem('ghp_short')).toContain('너무 짧아요')
  })
  it('연결 실패 안내: 오프라인일 때만 "인터넷 연결"', () => {
    expect(connectionMessage(false)).toBe('인터넷 연결을 확인해 주세요.')
    expect(connectionMessage(true)).toContain('확장 프로그램')
  })
})
