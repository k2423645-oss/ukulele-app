import type { PinHash } from './types'

/** 로그인 ID 비교용 정규화: 앞뒤 공백 제거 + 대소문자 무시 (SPEC 3.1) */
export function normalizeLoginId(id: string): string {
  return id.trim().toLowerCase()
}

export function sameLoginId(a: string, b: string): boolean {
  return normalizeLoginId(a) === normalizeLoginId(b)
}

/**
 * 비밀번호 칸 키패드 결정.
 * 학생 ID는 이름(한글)이라 숫자 키패드, 영문/숫자로만 된 ID(관리자)는 일반 키패드.
 * 관리자 ID 자체는 프론트가 알 수 없으므로(Secret) 글자 종류로만 판단한다.
 */
export function looksLikeAdminId(id: string): boolean {
  const t = id.trim()
  return t.length > 0 && /^[A-Za-z][A-Za-z0-9._-]*$/.test(t)
}

function b64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const bin = atob(b64)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

function bytesToB64(bytes: Uint8Array): string {
  let bin = ''
  for (const b of bytes) bin += String.fromCharCode(b)
  return btoa(bin)
}

/** 상수 시간 비교 (길이가 같을 때) */
function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i]
  return diff === 0
}

async function pbkdf2(password: string, salt: Uint8Array<ArrayBuffer>, iter: number, lenBytes: number) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, [
    'deriveBits',
  ])
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, key, lenBytes * 8)
  return new Uint8Array(bits)
}

/**
 * tools/xlsx_to_json.py 의 hash_pin 과 호환되는 PIN 검증 (WebCrypto — 브라우저·Worker 공용).
 * PBKDF2-SHA256, salt/hash base64.
 */
export async function verifyPin(pin: string, stored: PinHash | null | undefined): Promise<boolean> {
  if (!stored || stored.algo !== 'PBKDF2-SHA256') return false
  const expected = b64ToBytes(stored.hash)
  const actual = await pbkdf2(pin, b64ToBytes(stored.salt), stored.iter, expected.length)
  return timingSafeEqual(actual, expected)
}

/** 비밀번호 재설정 등에서 쓰는 해시 생성 (변환기와 같은 형식) */
export async function hashPin(pin: string, iter = 100_000): Promise<PinHash> {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const hash = await pbkdf2(pin, salt, iter, 32)
  return { algo: 'PBKDF2-SHA256', iter, salt: bytesToB64(salt), hash: bytesToB64(hash) }
}
