import { execFileSync } from 'node:child_process'
import { describe, expect, it } from 'vitest'
import { verifyPin } from '../../src/domain/auth'
import { signJwt, verifyJwt } from './jwt'
import { DUMMY_HASH, parsePasswordHash } from './password'

const SECRET = 'test-secret-0123456789-0123456789-abcdef'

describe('JWT HS256', () => {
  it('서명 → 검증 (역할·만료 포함)', async () => {
    const t = await signJwt({ sub: 's_001', role: 'student' }, 60, SECRET, 1000)
    expect(await verifyJwt(t, SECRET, 1030)).toMatchObject({ sub: 's_001', role: 'student', iat: 1000, exp: 1060 })
  })
  it('만료·다른 키·변조·none 알고리즘 거부', async () => {
    const t = await signJwt({ sub: 'admin', role: 'admin' }, 60, SECRET, 1000)
    expect(await verifyJwt(t, SECRET, 1060)).toBeNull()
    expect(await verifyJwt(t, SECRET + 'x', 1030)).toBeNull()
    const [h, p, s] = t.split('.')
    const forged = btoa(JSON.stringify({ sub: 's_001', role: 'admin', iat: 1000, exp: 9e9 })).replace(/=+$/, '')
    expect(await verifyJwt(`${h}.${forged}.${s}`, SECRET, 1030)).toBeNull()
    const none = btoa(JSON.stringify({ alg: 'none', typ: 'JWT' })).replace(/=+$/, '')
    expect(await verifyJwt(`${none}.${p}.`, SECRET, 1030)).toBeNull()
    expect(await verifyJwt('garbage', SECRET, 1030)).toBeNull()
  })
  it('짧은 비밀키는 거부', async () => {
    await expect(signJwt({ sub: 'admin', role: 'admin' }, 60, 'short')).rejects.toThrow('32자')
  })
})

describe('관리자 비밀번호 해시 (npm run hash-password 형식)', () => {
  it('스크립트로 만든 해시를 Worker 가 검증', async () => {
    const out = execFileSync('node', ['tools/hash-password.mjs'], { input: 'correct horse 1\ncorrect horse 1\n', encoding: 'utf8', stdio: ['pipe', 'pipe', 'ignore'] })
    const hash = parsePasswordHash(out.trim())
    expect(hash).toMatchObject({ algo: 'PBKDF2-SHA256', iter: 100000 })
    expect(await verifyPin('correct horse 1', hash)).toBe(true)
    expect(await verifyPin('correct horse 2', hash)).toBe(false)
  })
  it('잘못된 형식은 null, 가짜 해시는 아무 비밀번호도 통과 안 함', async () => {
    expect(parsePasswordHash('1234')).toBeNull()
    expect(parsePasswordHash('pbkdf2-sha256$100000$AAAA$BBBB')).toBeNull() // $ 구분 형식은 받지 않음
    expect(parsePasswordHash(undefined)).toBeNull()
    expect(await verifyPin('anything', DUMMY_HASH)).toBe(false)
  })
})
