// 관리자 비밀번호 해시: "pbkdf2-sha256:<iter>:<salt b64>:<hash b64>" (tools/hash-password.mjs 가 만듦)
// 구분자로 $ 를 쓰지 않는다 — .env 파일·PowerShell 에서 $ 가 변수로 해석돼 값이 깨지기 때문.
// 학생 PIN 과 같은 PBKDF2-SHA256 형식이라 검증 함수(verifyPin)를 같이 쓴다.
import type { PinHash } from '../../src/domain/types'

export function parsePasswordHash(s: string | undefined): PinHash | null {
  const m = /^pbkdf2-sha256:(\d+):([A-Za-z0-9+/=]+):([A-Za-z0-9+/=]+)$/.exec((s ?? '').trim())
  if (!m) return null
  return { algo: 'PBKDF2-SHA256', iter: Number(m[1]), salt: m[2], hash: m[3] }
}

/** 없는 아이디도 같은 시간이 걸리도록 검증할 가짜 해시 (아이디 존재 여부 추측 방지) */
export const DUMMY_HASH: PinHash = {
  algo: 'PBKDF2-SHA256',
  iter: 100000,
  salt: 'AAAAAAAAAAAAAAAAAAAAAA==',
  hash: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=',
}
