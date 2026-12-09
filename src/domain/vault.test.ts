import { describe, expect, it } from 'vitest'
import { seedDatabase } from '../data/seed'
import type { Meta, StudentAccess } from './crypto'
import { addCredit, saveLog, saveSong, setStudentPin, updateSettings, updateStudent } from './ops'
import type { Database } from './types'
import { planStudentFiles, syncAccess, type AdminVault } from './vault'

const NOW = '2026-12-09T10:00:00+09:00'
const meta: Meta = { format: 1, salt: 'c2FsdHNhbHRzYWx0c2FsdA==', kdf: { name: 'PBKDF2-SHA256', iterations: 300000 }, adminIdHash: 'x' }

// 테스트용 가짜 키 계산: 호출 횟수를 세고, 결과는 재료로 정해짐
function fakeDerive() {
  const calls: string[] = []
  const derive = async (loginId: string, pin: string, m: Meta): Promise<StudentAccess> => {
    calls.push(loginId)
    const id = `${loginId.trim().toLowerCase()}-${pin}-${m.kdf.iterations}`
    return { fileId: Buffer.from(id).toString('hex').slice(0, 32).padEnd(32, '0'), key: Buffer.from(id).toString('base64') }
  }
  return { calls, derive }
}

async function vault(db: Database, prev: AdminVault | null, derive: ReturnType<typeof fakeDerive>['derive']): Promise<AdminVault> {
  return { db, access: await syncAccess(db, prev?.access ?? {}, meta, undefined, derive) }
}
const ids = (p: ReturnType<typeof planStudentFiles>) => p.write.map((w) => w.studentId).sort()

describe('syncAccess — 바뀐 학생만 키 다시 계산', () => {
  it('처음엔 파일이 있어야 할 학생 모두, 다음엔 0명', async () => {
    const f = fakeDerive()
    const v = await vault(seedDatabase(), null, f.derive)
    expect(Object.keys(v.access).sort()).toEqual(['s_001', 's_002', 's_003'])
    expect(f.calls).toHaveLength(3)
    await vault(v.db, v, f.derive)
    expect(f.calls).toHaveLength(3)
  })
  it('비밀번호·아이디·반복 횟수가 바뀐 학생만, 종료·비밀번호 없는 학생은 빠짐', async () => {
    const f = fakeDerive()
    const v1 = await vault(seedDatabase(), null, f.derive)
    let db = setStudentPin(v1.db, 's_002', '7777', NOW)
    const s3 = db.students.find((s) => s.id === 's_003')!
    db = updateStudent(db, 's_003', { ...s3, status: 'ended' }, NOW)
    db.students.find((s) => s.id === 's_001')!.pin = null
    const v2 = await vault(db, v1, f.derive)
    expect(f.calls.slice(3)).toEqual(['이준호'])
    expect(Object.keys(v2.access)).toEqual(['s_002'])
    const more = await syncAccess(v2.db, v2.access, { ...meta, kdf: { ...meta.kdf, iterations: 400000 } }, undefined, f.derive)
    expect(f.calls).toHaveLength(5) // 반복 횟수가 바뀌면 다시
    expect(more.s_002.iterations).toBe(400000)
  })
})

describe('planStudentFiles — 영향받은 학생 파일만 (SPEC 7.3)', () => {
  it('처음 설정: 전부 올림', async () => {
    const v = await vault(seedDatabase(), null, fakeDerive().derive)
    const p = planStudentFiles(null, v)
    expect(ids(p)).toEqual(['s_001', 's_002', 's_003'])
    expect(p.remove).toEqual([])
    expect(p.write.every((w) => w.path === `students/${v.access[w.studentId].fileId}.enc`)).toBe(true)
  })

  it('이준호 충전 → 이준호 파일 1개만', async () => {
    const f = fakeDerive()
    const v1 = await vault(seedDatabase(), null, f.derive)
    const v2 = await vault(addCredit(v1.db, { studentId: 's_002', date: '2026-12-09', count: 10, note: '' }), v1, f.derive)
    const p = planStudentFiles(v1, v2)
    expect(ids(p)).toEqual(['s_002'])
    expect(p.remove).toEqual([])
  })

  it('비공개 메모·학생 메모·충전 메모만 바뀌면 학생 파일은 그대로 (묶음에 없는 내용)', async () => {
    const f = fakeDerive()
    const v1 = await vault(seedDatabase(), null, f.derive)
    let db = saveLog(v1.db, 'log_00007', { ...v1.db.lessonLogs.find((l) => l.id === 'log_00007')!, privateNote: '새 비공개 메모' }, NOW)
    const s1 = db.students[0]
    db = updateStudent(db, s1.id, { ...s1, memo: '새 학생 메모' }, NOW)
    const v2 = await vault(db, v1, f.derive)
    expect(planStudentFiles(v1, v2).write).toEqual([])
  })

  it('전체 공개 레슨곡 추가·차감 규칙 변경 → 모두', async () => {
    const f = fakeDerive()
    const v1 = await vault(seedDatabase(), null, f.derive)
    const song = saveSong(v1.db, null, { startDate: '2026-12-20', title: '새 곡', artist: '', body: '', sheets: [], videoUrl: '', audience: { type: 'all', studentIds: [], groupIds: [] }, pinned: false }, NOW).db
    expect(ids(planStudentFiles(v1, await vault(song, v1, f.derive)))).toEqual(['s_001', 's_002', 's_003'])
    const rules = updateSettings(v1.db, { deductRules: { ...v1.db.settings.deductRules, no_show: false } })
    expect(ids(planStudentFiles(v1, await vault(rules, v1, f.derive)))).toHaveLength(3)
  })

  it('비밀번호 변경 → 새 경로로 올리고 옛 파일 삭제, 종료 → 삭제만', async () => {
    const f = fakeDerive()
    const v1 = await vault(seedDatabase(), null, f.derive)
    const oldPath = `students/${v1.access.s_002.fileId}.enc`
    const v2 = await vault(setStudentPin(v1.db, 's_002', '7777', NOW), v1, f.derive)
    const p = planStudentFiles(v1, v2)
    expect(ids(p)).toEqual(['s_002'])
    expect(p.write[0].path).not.toBe(oldPath)
    expect(p.remove).toEqual([oldPath])

    const s3 = v1.db.students.find((s) => s.id === 's_003')!
    const v3 = await vault(updateStudent(v1.db, 's_003', { ...s3, status: 'ended' }, NOW), v1, f.derive)
    const p3 = planStudentFiles(v1, v3)
    expect(p3.write).toEqual([])
    expect(p3.remove).toEqual([`students/${v1.access.s_003.fileId}.enc`])
  })
})
