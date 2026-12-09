import { useQuery } from '@tanstack/react-query'
import { useEffect } from 'react'
import { api } from '.'
import { useAuth } from '../auth/AuthContext'
import { AuthError } from './adapter'

export function useSettings() {
  return useQuery({ queryKey: ['settings'], queryFn: () => api.getSettings(), staleTime: Infinity })
}

/** 학생 첫 화면 데이터 (/api/bootstrap). 401이면 로그아웃 → 로그인 화면 (SPEC 3.2) */
export function useStudentBootstrap() {
  const { state, logout } = useAuth()
  const token = state.status === 'authed' ? state.token : ''
  const q = useQuery({
    queryKey: ['bootstrap', 'student', token],
    queryFn: () => api.getStudentBootstrap(token),
    enabled: !!token,
    staleTime: 30_000,
    retry: (n, e) => !(e instanceof AuthError) && n < 1,
  })
  useEffect(() => {
    if (q.error instanceof AuthError) logout()
  }, [q.error, logout])
  return q
}
