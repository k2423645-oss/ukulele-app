import { Navigate, Outlet } from 'react-router-dom'
import { homePathFor } from '../domain/permissions'
import type { Role } from '../domain/types'
import { useAuth } from './AuthContext'
import { FullScreenSpinner } from '../components/FullScreenSpinner'

/** 역할이 맞지 않으면 본인 첫 화면으로, 로그인 전이면 로그인 화면으로 보낸다. */
export function RequireRole({ role }: { role: Role }) {
  const { state } = useAuth()
  if (state.status === 'loading') return <FullScreenSpinner />
  if (state.status === 'guest') return <Navigate to="/login" replace />
  if (state.profile.role !== role) return <Navigate to={homePathFor(state.profile.role)} replace />
  return <Outlet />
}

/** "/" 진입 시 역할별 첫 화면으로 */
export function RoleRedirect() {
  const { state } = useAuth()
  if (state.status === 'loading') return <FullScreenSpinner />
  if (state.status === 'guest') return <Navigate to="/login" replace />
  return <Navigate to={homePathFor(state.profile.role)} replace />
}
