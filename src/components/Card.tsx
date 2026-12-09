import type { ReactNode } from 'react'

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={`rounded-card bg-card p-5 shadow-[0_1px_2px_rgba(0,0,0,0.03)] ${className}`}>{children}</section>
}
