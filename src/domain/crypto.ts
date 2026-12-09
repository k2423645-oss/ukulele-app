// GitHub 전용 모드 암호화 (SPEC 3.2·3.3) — WebCrypto: PBKDF2-SHA256 → AES-GCM 256
// 저장소에는 이 모듈로 암호화한 파일과 개인정보 없는 meta.json 만 올라간다.
import { normalizeLoginId } from './auth'

/** 기본 반복 횟수: PC Chromium 약 0.12초 실측, 휴대폰은 약 0.3~1.2초 추정 (설정 → "이 기기 속도 재기") */
export const DEFAULT_ITERATIONS = 300_000
export const MIN_ADMIN_PASSWORD = 8

/** 저장소 meta.json (평문, 개인정보 없음) */
export interface Meta {
  format: 1
  /** 저장소마다 임의 16바이트 (base64) */
  salt: string
  kdf: { name: 'PBKDF2-SHA256'; iterations: number }
  /** SHA-256(salt + 정규화한 관리자 ID) — 로그인 화면에서 관리자/학생 구분용 */
  adminIdHash: string
}

/** 암호화 파일 (admin.enc, students/<id>.enc) */
export interface EncFile {
  v: 1
  alg: 'AES-GCM'
  iv: string // 12바이트 base64
  ct: string // 암호문 base64
}

/** 학생 파일 이름과 키 (admin.enc 의 access 에 보관) */
export interface StudentAccess {
  fileId: string // 32자 hex
  key: string // AES 256 원시 키 base64
}

export class DecryptError extends Error {}

const enc = new TextEncoder()
const dec = new TextDecoder()

export function toB64(bytes: Uint8Array): string {
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(s)
}
export function fromB64(b64: string): Uint8Array<ArrayBuffer> {
  const s = atob(b64)
  const out = new Uint8Array(s.length)
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i)
  return out
}
const toHex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')

function concat(...parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let o = 0
  for (const p of parts) {
    out.set(p, o)
    o += p.length
  }
  return out
}

/** PBKDF2-SHA256. salt = meta.salt + 용도 문자열 (같은 비밀번호라도 용도마다 다른 키) */
async function pbkdf2(secret: string, meta: Pick<Meta, 'salt' | 'kdf'>, purpose: string, bits: number) {
  const base = await crypto.subtle.importKey('raw', enc.encode(secret), 'PBKDF2', false, ['deriveBits'])
  const salt = concat(fromB64(meta.salt), enc.encode(':' + purpose))
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: meta.kdf.iterations }, base, bits))
}

async function sha256(bytes: Uint8Array<ArrayBuffer>) {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
}

export async function newMeta(adminId: string, iterations = DEFAULT_ITERATIONS): Promise<Meta> {
  const salt = toB64(crypto.getRandomValues(new Uint8Array(16)))
  return { format: 1, salt, kdf: { name: 'PBKDF2-SHA256', iterations }, adminIdHash: await adminIdHash(adminId, salt) }
}

export async function adminIdHash(adminId: string, salt: string): Promise<string> {
  return toHex(await sha256(concat(fromB64(salt), enc.encode(':admin-id:' + normalizeLoginId(adminId)))))
}

/** 관리자 키 (원시 키 base64 — 탭이 열려 있는 동안 sessionStorage 에 둔다) */
export async function deriveAdminKey(password: string, meta: Meta): Promise<string> {
  return toB64(await pbkdf2(password, meta, 'admin', 256))
}

/**
 * 학생 파일 이름 + 키: PBKDF2(정규화한 ID + 줄바꿈 + 비밀번호) 512비트
 * 앞 256비트 = AES 키, 뒤 256비트의 SHA-256 앞 16바이트 = 파일 id.
 * 파일 이름도 비밀번호에 달려 있어 이름 목록만으로는 누가 학생인지 알 수 없다 (SPEC 3.2).
 */
export async function deriveStudentAccess(loginId: string, pin: string, meta: Meta): Promise<StudentAccess> {
  const bits = await pbkdf2(`${normalizeLoginId(loginId)}\n${pin.trim()}`, meta, 'student', 512)
  return { key: toB64(bits.slice(0, 32)), fileId: toHex((await sha256(bits.slice(32))).slice(0, 16)) }
}

export const studentPath = (fileId: string) => `students/${fileId}.enc`
export const ADMIN_PATH = 'admin.enc'
export const META_PATH = 'meta.json'

const importKey = (raw: string) => crypto.subtle.importKey('raw', fromB64(raw), 'AES-GCM', false, ['encrypt', 'decrypt'])

/** JSON → 암호화 파일. AAD = 파일 경로 (다른 경로로 옮겨 붙인 파일은 해독 실패) */
export async function encryptJson(rawKey: string, path: string, data: unknown): Promise<EncFile> {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(path) }, await importKey(rawKey), enc.encode(JSON.stringify(data)))
  return { v: 1, alg: 'AES-GCM', iv: toB64(iv), ct: toB64(new Uint8Array(ct)) }
}

/** 해독. 키가 틀리거나 파일이 바뀌었으면 DecryptError */
export async function decryptJson<T>(rawKey: string, path: string, file: EncFile): Promise<T> {
  try {
    if (file?.v !== 1 || file.alg !== 'AES-GCM') throw new Error('format')
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(file.iv), additionalData: enc.encode(path) }, await importKey(rawKey), fromB64(file.ct))
    return JSON.parse(dec.decode(pt)) as T
  } catch {
    throw new DecryptError('해독하지 못했어요')
  }
}

/** 이 기기에서 PBKDF2 가 얼마나 걸리는지 (ms) */
export async function measureKdf(iterations: number): Promise<number> {
  const meta = { salt: toB64(crypto.getRandomValues(new Uint8Array(16))), kdf: { name: 'PBKDF2-SHA256' as const, iterations } }
  const t = performance.now()
  await pbkdf2('benchmark\n0000', meta, 'student', 512)
  return Math.round(performance.now() - t)
}
