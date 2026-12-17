// admin.enc 의 내용과 "어떤 학생 파일을 다시 올릴지" 계산 (SPEC 7.1·7.3) — 순수 함수 + 키 계산
import { normalizeLoginId } from './auth'
import { deriveStudentAccess, studentPath, type Meta, type StudentAccess } from './crypto'
import { buildStudentBootstrap } from './permissions'
import type { Database, Student, StudentBootstrap } from './types'

/** 학생 한 명의 파일 이름·키 + 그것을 만든 재료 (재료가 바뀌면 다시 계산) */
export interface AccessEntry extends StudentAccess {
  loginId: string // 정규화한 아이디
  pin: string
  iterations: number
  salt: string
}

/** 관리자만 쓰는 비밀 값 — 학생 파일·백업(Database)에는 들어가지 않는다 */
export interface VaultSecrets {
  /** 신청곡(Apps Script) 관리자 키 (SPEC 7.5) */
  requestsKey?: string
}

/** admin.enc 에 암호화해 넣는 내용 */
export interface AdminVault {
  db: Database
  access: Record<string, AccessEntry>
  secrets?: VaultSecrets
}

/** 학생 파일이 있어야 하는 학생: 종료가 아니고 비밀번호가 있음 (SPEC 3.1) */
export const hasStudentFile = (s: Student) => s.status !== 'ended' && !!s.pin

type Derive = (loginId: string, pin: string, meta: Meta) => Promise<StudentAccess>

/**
 * 학생별 파일 이름·키. 아이디·비밀번호·반복 횟수·salt 가 그대로면 이전 값을 다시 쓰고,
 * 바뀐 학생만 PBKDF2 를 다시 돌린다 (학생당 약 0.1~1초).
 */
export async function syncAccess(
  db: Database,
  prev: Record<string, AccessEntry>,
  meta: Meta,
  onProgress?: (done: number, total: number) => void,
  derive: Derive = deriveStudentAccess,
): Promise<Record<string, AccessEntry>> {
  const targets = db.students.filter(hasStudentFile)
  const next: Record<string, AccessEntry> = {}
  let done = 0
  for (const s of targets) {
    const loginId = normalizeLoginId(s.loginId)
    const p = prev[s.id]
    if (p && p.loginId === loginId && p.pin === s.pin && p.iterations === meta.kdf.iterations && p.salt === meta.salt) next[s.id] = p
    else next[s.id] = { ...(await derive(s.loginId, s.pin!, meta)), loginId, pin: s.pin!, iterations: meta.kdf.iterations, salt: meta.salt }
    onProgress?.(++done, targets.length)
  }
  return next
}

export interface StudentFileWrite {
  studentId: string
  path: string
  key: string
  bundle: StudentBootstrap
}
export interface UploadPlan {
  write: StudentFileWrite[]
  remove: string[]
}

/**
 * 다시 올릴 학생 파일 = 파일 이름이 바뀌었거나(비밀번호·아이디 변경, 새 학생) 평문 묶음이 달라진 학생.
 * 지울 파일 = 이전에 있었는데 이제 쓰지 않는 경로 (삭제·종료·비밀번호 변경).
 * prev 가 null 이면(처음 설정·가져오기) 전부 새로.
 */
export function planStudentFiles(prev: AdminVault | null, next: AdminVault): UploadPlan {
  const write: StudentFileWrite[] = []
  for (const [studentId, a] of Object.entries(next.access)) {
    const bundle = buildStudentBootstrap(next.db, studentId)
    if (!bundle) continue
    const before = prev?.access[studentId]
    const unchanged =
      before && before.fileId === a.fileId && JSON.stringify(buildStudentBootstrap(prev!.db, studentId)) === JSON.stringify(bundle)
    if (!unchanged) write.push({ studentId, path: studentPath(a.fileId), key: a.key, bundle })
  }
  const keep = new Set(Object.values(next.access).map((a) => studentPath(a.fileId)))
  const remove = Object.values(prev?.access ?? {})
    .map((a) => studentPath(a.fileId))
    .filter((p) => !keep.has(p))
  return { write, remove: [...new Set(remove)] }
}
