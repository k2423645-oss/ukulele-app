// JWT HS256 (SPEC 3.2) — WebCrypto 만 사용
import type { Role } from '../../src/domain/types'

export interface Claims {
  sub: string
  role: Role
  iat: number // 초
  exp: number // 초
}

const enc = new TextEncoder()
const b64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const b64urlJson = (v: unknown) => b64url(enc.encode(JSON.stringify(v)))
function fromB64url(s: string): Uint8Array<ArrayBuffer> {
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4))
  return Uint8Array.from(b, (c) => c.charCodeAt(0))
}

async function key(secret: string) {
  if (secret.length < 32) throw new Error('JWT_SECRET 은 32자 이상이어야 해요')
  return crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify'])
}

export async function signJwt(claims: Omit<Claims, 'iat' | 'exp'>, ttlSec: number, secret: string, nowSec = Math.floor(Date.now() / 1000)) {
  const body = `${b64urlJson({ alg: 'HS256', typ: 'JWT' })}.${b64urlJson({ ...claims, iat: nowSec, exp: nowSec + ttlSec })}`
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', await key(secret), enc.encode(body)))
  return `${body}.${b64url(sig)}`
}

/** 서명·알고리즘·만료 확인. 잘못되면 null */
export async function verifyJwt(token: string, secret: string, nowSec = Math.floor(Date.now() / 1000)): Promise<Claims | null> {
  const parts = token.split('.')
  if (parts.length !== 3) return null
  try {
    const header = JSON.parse(new TextDecoder().decode(fromB64url(parts[0])))
    if (header.alg !== 'HS256') return null
    const ok = await crypto.subtle.verify('HMAC', await key(secret), fromB64url(parts[2]), enc.encode(`${parts[0]}.${parts[1]}`))
    if (!ok) return null
    const c = JSON.parse(new TextDecoder().decode(fromB64url(parts[1]))) as Claims
    if (typeof c.exp !== 'number' || c.exp <= nowSec) return null
    if (c.role !== 'admin' && c.role !== 'student') return null
    return c
  } catch {
    return null
  }
}
