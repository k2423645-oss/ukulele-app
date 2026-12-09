// GitHub 토큰 붙여 넣기 검사 — 헤더에 넣을 수 없는 글자(한글·공백 등)가 섞이면 브라우저가 요청 전에 막아
// "인터넷 연결" 오류처럼 보이므로, 저장 전에 분명한 안내로 막는다.
import { OpError } from './errors'

/** 앞뒤 공백을 지운 토큰. 쓸 수 없는 글자가 있거나 너무 짧으면 OpError */
export function cleanGithubToken(raw: string): string {
  const token = raw.trim()
  if (!token) throw new OpError('NO_TOKEN', 'GitHub 토큰을 입력해 주세요.')
  if (/[^\x21-\x7E]/.test(token))
    throw new OpError('TOKEN_CHARS', '토큰에 쓸 수 없는 글자(한글·띄어쓰기 등)가 들어 있어요. GitHub 에서 복사한 토큰만 그대로 붙여 넣어 주세요.')
  if (token.length < 20) throw new OpError('TOKEN_SHORT', '토큰이 너무 짧아요. GitHub 에서 만든 토큰 전체를 붙여 넣어 주세요.')
  return token
}

/** 화면에서 미리 보여 줄 문제 (없으면 null) */
export function githubTokenProblem(raw: string): string | null {
  try {
    cleanGithubToken(raw)
    return null
  } catch (e) {
    return (e as OpError).message
  }
}

/** fetch 자체가 실패했을 때 안내 (실제로 오프라인인지 구분) */
export function connectionMessage(online: boolean): string {
  return online
    ? 'GitHub 에 연결하지 못했어요. 토큰에 다른 글자가 섞였는지, 광고 차단 같은 브라우저 확장 프로그램이 막고 있는지 확인해 주세요.'
    : '인터넷 연결을 확인해 주세요.'
}
