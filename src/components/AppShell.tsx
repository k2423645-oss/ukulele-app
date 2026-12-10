import type { ReactNode } from 'react'
import { Link, NavLink, Outlet } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'

export interface TabItem {
  to: string
  label: string
  icon: ReactNode
  end?: boolean
}

/**
 * 공통 화면 틀: 상단 헤더(로고만, 누르면 홈) · 본문 · 하단 탭바.
 * 앱 이름은 화면에 쓰지 않고 로고 alt 로만 둔다 (화면 읽기용).
 * 모바일 375px 기준, 최대 480px 중앙 정렬 (SPEC 5.0).
 * wide: 관리자 화면 — PC(≥1024px)에서 1200px 까지 넓혀 2단 배치
 */
export function AppShell({
  appName,
  homeTo,
  tabs,
  wide = false,
}: {
  appName: string
  homeTo: string
  tabs: TabItem[]
  wide?: boolean
}) {
  const { logout } = useAuth()
  const width = wide ? 'max-w-[480px] lg:max-w-[1200px]' : 'max-w-[480px]'
  return (
    <div className={`mx-auto flex min-h-dvh ${width} flex-col bg-bg`}>
      <header className="sticky top-0 z-10 flex h-14 items-center justify-between bg-bg/90 px-5 backdrop-blur lg:h-16">
        <Link to={homeTo} className="-mx-1 flex min-h-11 items-center rounded-lg px-1">
          <img src="./logo.png" alt={appName || 'KIMSISO Ukulele'} className="size-10 object-contain lg:size-12" />
        </Link>
        <button type="button" onClick={logout} className="min-h-11 px-2 text-sm text-sub">
          로그아웃
        </button>
      </header>

      <main className="flex-1 px-5 pb-28 pt-2">
        <Outlet />
      </main>

      <nav
        className={`fixed inset-x-0 bottom-0 z-10 mx-auto ${width} border-t border-black/5 bg-card pb-[env(safe-area-inset-bottom)]`}
        aria-label="주요 메뉴"
      >
        <ul className="flex">
          {tabs.map((t) => (
            <li key={t.to} className="flex-1">
              <NavLink
                to={t.to}
                end={t.end}
                className={({ isActive }) =>
                  `flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${isActive ? 'text-primary' : 'text-sub'}`
                }
              >
                {t.icon}
                {t.label}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  )
}
