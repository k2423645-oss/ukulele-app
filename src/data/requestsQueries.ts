// 신청곡 목록 불러오기: 기기에 저장해 둔 목록을 먼저 보여 주고, 뒤에서 서버(Apps Script)에서 새로 받아 바꾼다.
// 관리자 로그인 직후·학생 로그인 직후 미리 불러오기(prefetch)도 여기서.
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { sessionStore, useAuth } from '../auth/AuthContext'
import { api } from '.'
import { useToken } from './adminHooks'
import type { SongRequest } from '../domain/requests'
import { requestsApi, requestsEnabled, RequestsKeyError } from './requests'
import { loadAdminList, loadMine, saveAdminList, saveMine } from './requestsCache'

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

export const allKey = (adminKey: string | null) => ['requests', 'all', adminKey] as const
export const mineKey = (student: string) => ['requests', 'mine', student] as const
const deviceAllKey = (adminKey: string | null) => ['requestsDevice', 'all', adminKey] as const
const deviceMineKey = (student: string) => ['requestsDevice', 'mine', student] as const

const STALE = 30_000
const retry = (n: number, e: unknown) => !(e instanceof RequestsKeyError) && n < 1

const allOptions = (adminKey: string | null, store: Store) => ({
  queryKey: allKey(adminKey),
  queryFn: async () => {
    const list = await requestsApi.list(adminKey!)
    void saveAdminList(store, adminKey!, list)
    return list
  },
  enabled: requestsEnabled && !!adminKey,
  staleTime: STALE,
  retry,
})

const mineOptions = (student: string, store: Store) => ({
  queryKey: mineKey(student),
  queryFn: async () => {
    const list = await requestsApi.mine(student)
    saveMine(store, student, list)
    return list
  },
  enabled: requestsEnabled && !!student,
  staleTime: STALE,
})

/** 미리 불러오기 (로그인 직후 레이아웃에서): 기기 목록을 메모리에 올리고 서버 목록도 받아 둔다 */
export function prefetchAll(qc: QueryClient, adminKey: string, store: Store) {
  if (!requestsEnabled) return
  void qc.prefetchQuery({ queryKey: deviceAllKey(adminKey), queryFn: () => loadAdminList(store, adminKey), staleTime: Infinity })
  void qc.prefetchQuery(allOptions(adminKey, store))
}

export function prefetchMine(qc: QueryClient, student: string, store: Store) {
  if (!requestsEnabled) return
  qc.setQueryData(deviceMineKey(student), loadMine(store, student))
  void qc.prefetchQuery(mineOptions(student, store))
}

/**
 * 화면에서 쓰는 목록. data = 서버 목록, 아직이면 기기 목록.
 * refreshing: 기기 목록을 보여 주면서 뒤에서 새로 받는 중 → 상단에 작게 "새로고침 중"
 * staleError: 새로 받지 못했지만 기기 목록은 보여 주는 중
 */
function useCached(q: { data: SongRequest[] | undefined; isFetching: boolean; isError: boolean; error: unknown; refetch: () => unknown; isPending: boolean }, device: SongRequest[] | null | undefined, deviceLoading: boolean) {
  const data = q.data ?? device ?? undefined
  return {
    data,
    /** 보여 줄 게 아무것도 없고 기다리는 중 */
    isPending: !data && (q.isPending || deviceLoading) && !q.isError,
    isError: q.isError && !data,
    staleError: q.isError && !!data,
    error: q.error,
    refreshing: !!data && q.isFetching,
    refetch: q.refetch,
  }
}

/** 신청곡 관리자 키 (admin.enc 안) */
export function useRequestsKey() {
  const token = useToken()
  return useQuery({ queryKey: ['requestsKey', token], queryFn: () => api.getRequestsKey(token), enabled: !!token })
}

/** 관리자 레이아웃: 로그인 직후 신청곡 목록 미리 불러오기 */
export function usePrefetchAdminRequests() {
  const qc = useQueryClient()
  const adminKey = useRequestsKey().data ?? null
  useEffect(() => {
    if (adminKey) prefetchAll(qc, adminKey, localStorage)
  }, [qc, adminKey])
}

/** 학생 레이아웃: 로그인 직후 내 신청곡 미리 불러오기 */
export function usePrefetchMyRequests() {
  const qc = useQueryClient()
  const { state } = useAuth()
  const name = state.status === 'authed' ? state.profile.name : ''
  useEffect(() => {
    if (name) prefetchMine(qc, name, sessionStore())
  }, [qc, name])
}

export function useAllRequests(adminKey: string | null, store: Store = localStorage) {
  const qc = useQueryClient()
  const device = useQuery({
    queryKey: deviceAllKey(adminKey),
    queryFn: () => loadAdminList(store, adminKey!),
    enabled: requestsEnabled && !!adminKey,
    staleTime: Infinity,
  })
  const q = useQuery(allOptions(adminKey, store))
  // 수정·삭제로 바꾼 목록도 기기에 저장
  useEffect(() => {
    if (adminKey && q.data && q.dataUpdatedAt) void saveAdminList(store, adminKey, q.data)
  }, [adminKey, q.data, q.dataUpdatedAt, store])
  const set = (fn: (old: SongRequest[]) => SongRequest[]) => qc.setQueryData<SongRequest[]>(allKey(adminKey), (old) => fn(old ?? device.data ?? []))
  return { ...useCached(q, device.data, device.isPending && device.fetchStatus !== 'idle'), set }
}

export function useMyRequests(student: string, store: Store) {
  const qc = useQueryClient()
  const device = useQuery({ queryKey: deviceMineKey(student), queryFn: () => loadMine(store, student), enabled: requestsEnabled, staleTime: Infinity })
  const q = useQuery(mineOptions(student, store))
  useEffect(() => {
    if (q.data && q.dataUpdatedAt) saveMine(store, student, q.data)
  }, [q.data, q.dataUpdatedAt, student, store])
  const set = (fn: (old: SongRequest[]) => SongRequest[]) => qc.setQueryData<SongRequest[]>(mineKey(student), (old) => fn(old ?? device.data ?? []))
  return { ...useCached(q, device.data, device.isPending && device.fetchStatus !== 'idle'), set }
}
