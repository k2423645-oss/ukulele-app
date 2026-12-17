import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useMemo } from 'react'
import { api } from '.'
import { useAuth } from '../auth/AuthContext'
import { useToast } from '../components/Toast'
import { computeCounts, type Counts } from '../domain/counts'
import { nowSeoul } from '../domain/date'
import { OpError } from '../domain/errors'
import type { Database, Group, Student } from '../domain/types'
import { AuthError } from './adapter'
import { Timing } from './saveTiming'

export function useToken() {
  const { state } = useAuth()
  return state.status === 'authed' ? state.token : ''
}

/** 관리자 전체 데이터 (/api/bootstrap 관리자) */
export function useAdminData() {
  const { logout } = useAuth()
  const token = useToken()
  const q = useQuery({
    queryKey: ['admin', token],
    queryFn: () => api.getAdminData(token),
    enabled: !!token,
    staleTime: 30_000,
    retry: (n, e) => !(e instanceof AuthError) && n < 1,
  })
  useEffect(() => {
    if (q.error instanceof AuthError) logout()
  }, [q.error, logout])
  return q
}

export type Result<T> = { ok: true; value: T } | { ok: false }

/**
 * 관리자 쓰기 공통: 실행 → 성공 토스트 + 데이터 다시 읽기 / 실패 토스트 (SPEC 5.0)
 * GitHub 전용 모드에서 성공 = 이 기기에 반영됨(업로드는 백그라운드, 상단 저장 상태 표시)
 * 검증 오류(OpError)는 그 메시지를, 그 외는 "저장하지 못했어요"를 보여준다.
 */
export function useAdminAction() {
  const token = useToken()
  const qc = useQueryClient()
  const toast = useToast()
  const { logout } = useAuth()
  return useCallback(
    async <T,>(fn: (token: string) => Promise<T>, okMessage = '저장했어요'): Promise<Result<T>> => {
      try {
        const tm = new Timing('screen')
        const value = await tm.step('변경 적용', () => fn(token))
        // GitHub 전용 모드: 이 기기 데이터를 다시 읽을 뿐이라 바로 끝난다 (업로드는 뒤에서, 상단 "저장 중…")
        await tm.step('화면 다시 그리기', () =>
          Promise.all([qc.invalidateQueries({ queryKey: ['admin'] }), qc.invalidateQueries({ queryKey: ['settings'] })]),
        )
        tm.end()
        if (okMessage) toast(okMessage)
        return { ok: true, value }
      } catch (e) {
        if (e instanceof AuthError) logout()
        toast(e instanceof OpError ? e.message : '저장하지 못했어요. 다시 시도해 주세요.', 'error')
        return { ok: false }
      }
    },
    [token, qc, toast, logout],
  )
}

/** 이 기기에서 저장할 수 있는지 (GitHub 전용 모드: 토큰 등록 여부, 목업은 항상 true) */
export function useCanWrite() {
  const token = useToken()
  return useQuery({
    queryKey: ['canWrite', token],
    queryFn: async () => (api.github ? api.github.canWrite(token) : true),
    enabled: !!token,
  })
}

/** 관리자 화면 공용 파생 값 */
export function useAdminDerived(db: Database | undefined) {
  return useMemo(() => {
    if (!db) return null
    const now = nowSeoul()
    const students = new Map<string, Student>(db.students.map((s) => [s.id, s]))
    const groups = new Map<string, Group>(db.groups.map((g) => [g.id, g]))
    const counts = new Map<string, Counts>(
      db.students.map((s) => [s.id, computeCounts(s, db.lessonLogs, db.credits, db.settings.deductRules)]),
    )
    const nameOf = (id: string) => students.get(id)?.name ?? '(삭제된 학생)'
    const isLow = (id: string) => (counts.get(id)?.remaining ?? 0) <= db.settings.lowRemainingThreshold
    return { db, now, today: now.date, students, groups, counts, nameOf, isLow }
  }, [db])
}
export type AdminDerived = NonNullable<ReturnType<typeof useAdminDerived>>
