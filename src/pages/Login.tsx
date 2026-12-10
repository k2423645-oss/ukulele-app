import { useEffect, useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { api } from '../data'
import { LoginError } from '../data/adapter'
import { useSettings } from '../data/hooks'
import { looksLikeAdminId } from '../domain/auth'
import { homePathFor } from '../domain/permissions'

export default function Login() {
  const { state, login } = useAuth()
  const { data: settings } = useSettings()
  const navigate = useNavigate()
  const [loginId, setLoginId] = useState('')
  const [password, setPassword] = useState('')
  const [remember, setRemember] = useState(true)
  const [rememberTouched, setRememberTouched] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  // GitHub 전용 모드: 저장소가 아직 비어 있으면 '처음 설정하기' 안내 (SPEC 7.4)
  const [setUp, setSetUp] = useState<boolean | null>(null)
  useEffect(() => {
    api.github?.isSetUp().then(setSetUp, () => setSetUp(null))
  }, [])

  if (state.status === 'authed') return <Navigate to={homePathFor(state.profile.role)} replace />

  const adminLike = looksLikeAdminId(loginId)
  // 로그인 유지: 학생 기본 ON, 관리자(영문 ID)는 기본 OFF — 직접 바꾸면 그 값을 유지
  const rememberChecked = rememberTouched ? remember : !adminLike

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!loginId.trim() || !password) {
      setError('아이디와 비밀번호를 입력해 주세요.')
      return
    }
    setSubmitting(true)
    setError(null)
    try {
      const session = await login(loginId, password, rememberChecked)
      navigate(homePathFor(session.role), { replace: true })
    } catch (err) {
      setError(err instanceof LoginError ? err.message : '로그인하지 못했어요. 다시 시도해 주세요.')
      setPassword('')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="mx-auto flex min-h-dvh max-w-[480px] flex-col justify-center bg-card px-6 py-10">
      <div className="flex flex-col items-center">
        {/* 앱 이름은 글자로 쓰지 않고 로고 alt 로만 (화면 읽기용) */}
        <h1>
          <img src="./logo.png" alt={settings?.appName || 'KIMSISO Ukulele'} className="size-36 object-contain" />
        </h1>
      </div>

      <form onSubmit={onSubmit} className="mt-10 space-y-3" noValidate>
        <label className="block">
          <span className="mb-1.5 block text-sm font-medium text-sub">아이디</span>
          <input
            name="loginId"
            value={loginId}
            onChange={(e) => setLoginId(e.target.value)}
            autoComplete="username"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            placeholder="이름"
            className="h-14 w-full rounded-btn bg-bg px-4 text-base outline-none ring-primary focus:ring-2"
          />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-sm font-medium text-sub">비밀번호</span>
          <input
            name="password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            // 학생은 숫자 키패드, 관리자 ID(영문)를 입력하면 일반 키패드
            inputMode={adminLike ? 'text' : 'numeric'}
            autoComplete="current-password"
            placeholder={adminLike ? '비밀번호' : '전화번호 뒤 4자리'}
            className="h-14 w-full rounded-btn bg-bg px-4 text-base outline-none ring-primary focus:ring-2"
          />
        </label>

        <label className="flex min-h-11 items-center gap-2 text-sm text-text">
          <input
            type="checkbox"
            checked={rememberChecked}
            onChange={(e) => {
              setRememberTouched(true)
              setRemember(e.target.checked)
            }}
            className="size-5 accent-primary"
          />
          로그인 유지
        </label>

        {error && (
          <p role="alert" className="flex items-start gap-1.5 rounded-btn bg-bg px-4 py-3 text-sm text-text">
            <span aria-hidden className="mt-px flex size-4 shrink-0 items-center justify-center rounded-full bg-text text-[11px] font-bold text-white">!</span>
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="h-14 w-full rounded-btn bg-primary text-base font-semibold text-white active:brightness-95 disabled:opacity-60"
        >
          {submitting ? '확인하는 중…' : '로그인'}
        </button>
      </form>

      <p className="mt-6 text-center text-sm text-sub">아이디는 이름, 비밀번호는 전화번호 뒤 4자리예요.</p>

      {setUp === false && (
        <div className="mt-6 rounded-btn bg-bg px-4 py-4 text-center text-sm">
          <p className="text-text">아직 처음 설정을 하지 않았어요.</p>
          <Link to="/setup" className="mt-2 inline-flex min-h-11 items-center font-semibold text-primary underline underline-offset-4">
            선생님: 처음 설정하기
          </Link>
        </div>
      )}
    </div>
  )
}
