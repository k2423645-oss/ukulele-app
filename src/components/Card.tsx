import type { ReactNode } from 'react'

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={`rounded-card bg-card p-5 shadow-[0_1px_2px_rgba(0,0,0,0.03)] ${className}`}>{children}</section>
}

/** 아직 만들지 않은 화면 자리 */
export function ComingSoon({ title, items }: { title: string; items: string[] }) {
  return (
    <Card>
      <h2 className="text-lg font-bold">{title}</h2>
      <p className="mt-1 text-sm text-sub">다음 단계에서 만들어요. 들어갈 내용:</p>
      <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-text/80">
        {items.map((i) => (
          <li key={i}>{i}</li>
        ))}
      </ul>
    </Card>
  )
}
