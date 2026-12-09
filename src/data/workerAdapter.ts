// 운영 어댑터 (VITE_DATA_MODE=worker) — Cloudflare Worker API (SPEC 7장) 호출
// 권한 확인·학생 데이터 필터는 Worker 가 한다. 이 파일은 요청만 보낸다.
import { OpError } from '../domain/errors'
import type { AttendanceEntry, BatchOp, GroupInput, LogInput, SessionPatch, SongInput, StudentInput } from '../domain/ops'
import type { Scope, SessionDraft } from '../domain/recurrence'
import type { Credit, Database, Group, GroupStatus, Profile, Session, Settings, Student, StudentBootstrap } from '../domain/types'
import { AuthError, LoginError, type AuthSession, type DataAdapter } from './adapter'

const BASE = (import.meta.env.VITE_API_BASE ?? '').replace(/\/$/, '')

interface ApiError {
  code: string
  message: string
  attempt?: number
}

async function call<T>(method: string, path: string, token?: string, body?: unknown): Promise<T> {
  let res: Response
  try {
    res = await fetch(`${BASE}${path}`, {
      method,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    })
  } catch {
    throw new OpError('NETWORK', '인터넷 연결을 확인해 주세요.')
  }
  if (res.ok) return (await res.json()) as T
  const err = ((await res.json().catch(() => null)) as { error?: ApiError } | null)?.error ?? {
    code: 'HTTP_' + res.status,
    message: '요청을 처리하지 못했어요. 다시 시도해 주세요.',
  }
  if (res.status === 401 && path !== '/api/login') throw new AuthError(err.message)
  throw Object.assign(new OpError(err.code, err.message), { status: res.status, attempt: err.attempt })
}

const enc = encodeURIComponent

export class WorkerAdapter implements DataAdapter {
  async login(loginId: string, password: string): Promise<AuthSession> {
    try {
      return await call<AuthSession>('POST', '/api/login', undefined, { loginId, password })
    } catch (e) {
      if (!(e instanceof OpError)) throw e
      const { code, message, attempt } = e as OpError & { attempt?: number }
      if (code === 'INVALID_CREDENTIALS') throw new LoginError('INVALID_CREDENTIALS', message, attempt)
      if (code === 'LOCKED' || code === 'IP_BLOCKED') throw new LoginError('LOCKED', message)
      if (code === 'ENDED') throw new LoginError('ENDED', message)
      if (code === 'NETWORK') throw new LoginError('NETWORK', message)
      throw new LoginError('NETWORK', message)
    }
  }

  async me(token: string): Promise<Profile | null> {
    try {
      return await call<Profile>('GET', '/api/me', token)
    } catch (e) {
      if (e instanceof AuthError) return null
      throw e
    }
  }

  getSettings = () => call<Settings>('GET', '/api/settings')
  getStudentBootstrap = (t: string) => call<StudentBootstrap>('GET', '/api/bootstrap', t)
  getAdminData = (t: string) => call<Database>('GET', '/api/bootstrap', t)
  exportData = (t: string) => call<Database>('GET', '/api/export', t)

  createSessions = (t: string, draft: SessionDraft) => call<Session[]>('POST', '/api/sessions/bulk', t, { draft })
  updateSession = async (t: string, id: string, scope: Scope, patch: SessionPatch) => {
    await call('PATCH', `/api/sessions/${enc(id)}?scope=${scope}`, t, { patch })
  }
  deleteSession = async (t: string, id: string, scope: Scope) => {
    await call('DELETE', `/api/sessions/${enc(id)}?scope=${scope}`, t)
  }
  batchSessions = async (t: string, ids: string[], op: BatchOp) => {
    await call('POST', '/api/sessions/batch', t, { ids, op })
  }
  saveAttendance = async (t: string, sessionId: string, entries: AttendanceEntry[]) => {
    await call('POST', `/api/sessions/${enc(sessionId)}/attendance`, t, { entries })
  }

  createStudent = (t: string, input: StudentInput) => call<{ student: Student; pin: string }>('POST', '/api/students', t, { input })
  updateStudent = async (t: string, id: string, input: StudentInput) => {
    await call('PATCH', `/api/students/${enc(id)}`, t, { input })
  }
  deleteStudent = async (t: string, id: string) => {
    await call('DELETE', `/api/students/${enc(id)}`, t)
  }
  resetPin = (t: string, id: string, mode: 'phone' | 'random') => call<{ pin: string }>('POST', `/api/students/${enc(id)}/reset-pin`, t, { mode })

  createGroup = (t: string, input: GroupInput) => call<Group>('POST', '/api/groups', t, { input })
  updateGroup = async (t: string, id: string, input: GroupInput, applyToFuture: boolean) => {
    await call('PATCH', `/api/groups/${enc(id)}`, t, { input, applyToFuture })
  }
  setGroupStatus = async (t: string, id: string, status: GroupStatus) => {
    await call('PATCH', `/api/groups/${enc(id)}`, t, { status })
  }
  deleteGroup = async (t: string, id: string) => {
    await call('DELETE', `/api/groups/${enc(id)}`, t)
  }

  addCredit = async (t: string, input: Omit<Credit, 'id'>) => {
    await call('POST', '/api/credits', t, { input })
  }
  deleteCredit = async (t: string, id: string) => {
    await call('DELETE', `/api/credits/${enc(id)}`, t)
  }
  saveLog = async (t: string, id: string | null, input: LogInput) => {
    await call(id ? 'PATCH' : 'POST', id ? `/api/logs/${enc(id)}` : '/api/logs', t, { input })
  }
  deleteLog = async (t: string, id: string) => {
    await call('DELETE', `/api/logs/${enc(id)}`, t)
  }
  saveSong = async (t: string, id: string | null, input: SongInput) =>
    (await call<{ id: string }>(id ? 'PATCH' : 'POST', id ? `/api/songs/${enc(id)}` : '/api/songs', t, { input })).id
  deleteSong = async (t: string, id: string) => {
    await call('DELETE', `/api/songs/${enc(id)}`, t)
  }
  updateSettings = async (t: string, patch: Partial<Settings>) => {
    await call('PATCH', '/api/settings', t, { patch })
  }
  // resetSampleData 없음 — 운영에는 "샘플 데이터로 초기화"가 없다
}

export const createAdapter = (): DataAdapter => new WorkerAdapter()
