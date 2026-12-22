import { useQueryClient } from '@tanstack/react-query'
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { api } from '../data'
import type { AuthSession } from '../data/adapter'
import { clearMine } from '../data/requestsCache'
import type { Profile } from '../domain/types'

const TOKEN_KEY = 'ukulele:token'

type AuthState =
  | { status: 'loading' }
  | { status: 'guest' }
  | { status: 'authed'; token: string; profile: Profile }

interface AuthContextValue {
  state: AuthState
  login: (loginId: string, password: string, remember: boolean) => Promise<AuthSession>
  logout: () => void
}

const Ctx = createContext<AuthContextValue | null>(null)

function readStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY) ?? sessionStorage.getItem(TOKEN_KEY)
}
/** 로그인 정보와 같은 곳(로그인 유지 = localStorage, 아니면 탭을 닫을 때까지) — 학생 신청곡 목록 저장용 */
export function sessionStore(): Storage {
  return localStorage.getItem(TOKEN_KEY) ? localStorage : sessionStorage
}
function clearToken() {
  localStorage.removeItem(TOKEN_KEY)
  sessionStorage.removeItem(TOKEN_KEY)
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ status: 'loading' })
  const qc = useQueryClient()

  useEffect(() => {
    const token = readStoredToken()
    if (!token) {
      setState({ status: 'guest' })
      return
    }
    api.me(token).then(
      (profile) => {
        if (profile) setState({ status: 'authed', token, profile })
        else {
          clearToken()
          setState({ status: 'guest' })
        }
      },
      () => setState({ status: 'guest' }),
    )
  }, [])

  const login = useCallback(async (loginId: string, password: string, remember: boolean) => {
    const session = await api.login(loginId, password)
    clearToken()
    // 로그인 유지: 켜면 localStorage(기간 = 토큰 만료), 끄면 탭을 닫을 때까지만.
    // 관리자는 항상 탭을 닫을 때까지만 (로그인 정보에 관리자 키가 들어 있음, SPEC 3.7)
    ;(remember && session.role !== 'admin' ? localStorage : sessionStorage).setItem(TOKEN_KEY, session.token)
    setState({ status: 'authed', token: session.token, profile: session.profile })
    return session
  }, [])

  const logout = useCallback(() => {
    clearToken()
    // 기기에 저장해 둔 학생 신청곡 목록도 지운다 (관리자 목록은 관리자 키로 암호화돼 있어 그대로 둠)
    clearMine(localStorage)
    clearMine(sessionStorage)
    setState({ status: 'guest' })
    // 불러 둔 화면 데이터도 비운다 — 같은 기기에서 바로 다시 로그인해도 옛 데이터(최대 30초 캐시)가 보이지 않게
    qc.removeQueries()
  }, [qc])

  return <Ctx.Provider value={{ state, login, logout }}>{children}</Ctx.Provider>
}

export function useAuth() {
  const v = useContext(Ctx)
  if (!v) throw new Error('AuthProvider 안에서만 쓸 수 있어요')
  return v
}

/** 로그인된 화면에서만 사용 */
export function useProfile(): Profile {
  const { state } = useAuth()
  if (state.status !== 'authed') throw new Error('로그인이 필요해요')
  return state.profile
}
