import { describe, expect, it } from 'vitest'
import {
  adminIdHash,
  decryptJson,
  DecryptError,
  deriveAdminKey,
  deriveStudentAccess,
  encryptJson,
  fromB64,
  newMeta,
  studentPath,
  toB64,
  type Meta,
} from './crypto'

// 테스트는 반복 횟수를 줄여 빠르게 (형식·동작만 확인)
const meta = async (): Promise<Meta> => ({ ...(await newMeta('admin', 1000)) })

describe('meta.json', () => {
  it('저장소마다 다른 salt, 관리자 ID 는 해시로만 (원문 없음)', async () => {
    const [a, b] = [await newMeta('Teacher', 1000), await newMeta('Teacher', 1000)]
    expect(a.salt).not.toBe(b.salt)
    expect(JSON.stringify(a)).not.toContain('Teacher')
    expect(JSON.stringify(a)).not.toContain('teacher')
    expect(a.adminIdHash).toMatch(/^[0-9a-f]{64}$/)
    // 공백·대소문자 무시
    expect(await adminIdHash('  TEACHER ', a.salt)).toBe(a.adminIdHash)
    expect(await adminIdHash('teacher2', a.salt)).not.toBe(a.adminIdHash)
  })
})

describe('학생 파일 이름·키 (SPEC 3.2)', () => {
  it('같은 ID+비밀번호 → 같은 파일·키, 비밀번호가 다르면 다른 파일', async () => {
    const m = await meta()
    const a = await deriveStudentAccess(' 김하은 ', '0001', m)
    expect(await deriveStudentAccess('김하은', '0001 ', m)).toEqual(a)
    const wrong = await deriveStudentAccess('김하은', '0002', m)
    expect(wrong.fileId).not.toBe(a.fileId)
    expect(wrong.key).not.toBe(a.key)
    expect(a.fileId).toMatch(/^[0-9a-f]{32}$/)
    expect(fromB64(a.key)).toHaveLength(32)
    expect(studentPath(a.fileId)).toBe(`students/${a.fileId}.enc`)
  })
  it('파일 이름에 이름이 드러나지 않고, 저장소(salt)가 다르면 다른 파일', async () => {
    const [m1, m2] = [await meta(), await meta()]
    const a = await deriveStudentAccess('김하은', '0001', m1)
    expect((await deriveStudentAccess('김하은', '0001', m2)).fileId).not.toBe(a.fileId)
    expect(a.fileId).not.toContain('김하은')
  })
  it('관리자 키와 학생 키는 용도가 달라 같은 문자열이어도 다름', async () => {
    const m = await meta()
    const admin = await deriveAdminKey('김하은\n0001', m)
    expect(admin).not.toBe((await deriveStudentAccess('김하은', '0001', m)).key)
  })
})

describe('AES-GCM 암호화 파일 (SPEC 3.3)', () => {
  const data = { name: '김하은', phone: '010-0000-0001', comment: '스트로크가 안정적이에요' }

  it('왕복 + 암호문에 평문 없음 + 매번 새 IV', async () => {
    const key = toB64(crypto.getRandomValues(new Uint8Array(32)))
    const f1 = await encryptJson(key, 'admin.enc', data)
    const f2 = await encryptJson(key, 'admin.enc', data)
    expect(await decryptJson(key, 'admin.enc', f1)).toEqual(data)
    expect(f1.iv).not.toBe(f2.iv)
    expect(f1.ct).not.toBe(f2.ct)
    const raw = JSON.stringify(f1)
    for (const s of ['김하은', '010-0000-0001', '스트로크']) expect(raw).not.toContain(s)
    expect(new TextDecoder().decode(fromB64(f1.ct))).not.toContain('김하은')
  })

  it('틀린 키·다른 경로(AAD)·변조 → DecryptError', async () => {
    const key = toB64(crypto.getRandomValues(new Uint8Array(32)))
    const other = toB64(crypto.getRandomValues(new Uint8Array(32)))
    const f = await encryptJson(key, 'students/aa.enc', data)
    await expect(decryptJson(other, 'students/aa.enc', f)).rejects.toBeInstanceOf(DecryptError)
    await expect(decryptJson(key, 'students/bb.enc', f)).rejects.toBeInstanceOf(DecryptError)
    const bytes = fromB64(f.ct)
    bytes[0] ^= 1
    await expect(decryptJson(key, 'students/aa.enc', { ...f, ct: toB64(bytes) })).rejects.toBeInstanceOf(DecryptError)
    await expect(decryptJson(key, 'students/aa.enc', { v: 2 } as never)).rejects.toBeInstanceOf(DecryptError)
  })

  it('관리자 비밀번호로 만든 키로 왕복, 틀린 비밀번호는 실패', async () => {
    const m = await meta()
    const k = await deriveAdminKey('correct horse battery', m)
    const f = await encryptJson(k, 'admin.enc', data)
    expect(await decryptJson(await deriveAdminKey('correct horse battery', m), 'admin.enc', f)).toEqual(data)
    await expect(decryptJson(await deriveAdminKey('correct horse batterY', m), 'admin.enc', f)).rejects.toBeInstanceOf(DecryptError)
  })
})
