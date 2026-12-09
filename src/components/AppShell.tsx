import type { ReactNode } from 'react'
import { NavLink, Outlet } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { PlusIcon } from './icons'

export interface TabItem {
  to: string
  label: string
  icon: ReactNode
  end?: boolean
}

/**
 * 공통 화면 틀: 상단 헤더(로고+앱 이름) · 본문 · 하단 탭바.
 * 모바일 375px 기준, 최대 480px 중앙 정렬 (SPEC 5.0).
 */
export function AppShell({ appName, tabs, showFab = false }: { appName: string; tabs: TabItem[]; showFab?: boolean }) {
  const { logout } = useAuth()
  return (
    <div className="mx-auto flex min-h-dvh max-w-[480px] flex-col bg-bg">
      <header className="sticky top-0 z-10 flex h-14 items-center justify-between bg-bg/90 px-5 backdrop-blur">
        <div className="flex items-center gap-2">
          <img src="./logo.png" alt="" className="size-8 object-contain" />
          <span className="text-[17px] font-bold text-brown">{appName}</span>
        </div>
        <button type="button" onClick={logout} className="min-h-11 px-2 text-sm text-sub">
          로그아웃
        </button>
      </header>

      <main className="flex-1 px-5 pb-28 pt-2">
        <Outlet />
      </main>

      {showFab && (
        <button
          type="button"
          aria-label="추가"
          className="fixed bottom-24 right-[max(20px,calc(50vw-220px))] flex size-14 items-center justify-center rounded-full bg-primary text-white shadow-lg shadow-primary/30 active:scale-95"
        >
          <PlusIcon />
        </button>
      )}

      <nav
        className="fixed inset-x-0 bottom-0 z-10 mx-auto max-w-[480px] border-t border-black/5 bg-card pb-[env(safe-area-inset-bottom)]"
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
