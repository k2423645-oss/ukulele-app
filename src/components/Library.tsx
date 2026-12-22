// 자료실 공용 화면 조각 (학생·관리자): 분류 필터 · 검색 · 자료 한 줄 (SPEC 5.2·5.3)
import type { ReactNode } from 'react'
import { CATEGORY_LABEL, formatBytes, MATERIAL_CATEGORIES } from '../domain/materials'
import { formatDotDate } from '../domain/date'
import type { Material, MaterialCategory } from '../domain/types'
import { Chip, inputCls } from './form'

export type CategoryFilterValue = MaterialCategory | 'all'

export function CategoryFilter({ value, onChange }: { value: CategoryFilterValue; onChange: (v: CategoryFilterValue) => void }) {
  const items: { v: CategoryFilterValue; label: string }[] = [{ v: 'all', label: '전체' }, ...MATERIAL_CATEGORIES.map((c) => ({ v: c, label: CATEGORY_LABEL[c] }))]
  return (
    <div role="group" aria-label="분류" className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-1">
      {items.map((it) => (
        <Chip key={it.v} selected={value === it.v} onClick={() => onChange(it.v)}>
          {it.label}
        </Chip>
      ))}
    </div>
  )
}

export function SearchBox({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <input
      type="search"
      aria-label="자료 검색"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder="제목·설명·파일 이름으로 찾기"
      className={`${inputCls} mt-3 bg-card`}
    />
  )
}

/** 분류 색 — 글자만 살짝 구분 */
const CATEGORY_TONE: Record<MaterialCategory, string> = {
  sheet: 'bg-primary-soft text-primary',
  chord: 'bg-[#E8F3FF] text-scheduled',
  practice: 'bg-[#E8F8EE] text-done',
  etc: 'bg-bg text-sub',
}

export function CategoryTag({ category }: { category: MaterialCategory }) {
  return <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${CATEGORY_TONE[category]}`}>{CATEGORY_LABEL[category]}</span>
}

/** "PDF 1.5MB · 링크 · 2026. 12. 8." */
export function materialMeta(m: Material): string {
  return [m.file ? `PDF ${formatBytes(m.file.size)}` : '', m.link ? '링크' : '', formatDotDate(m.date)].filter(Boolean).join(' · ')
}

/** 자료 한 줄의 본문 (제목·분류·설명 2줄·정보) */
export function MaterialSummary({ m, extra }: { m: Material; extra?: ReactNode }) {
  return (
    <>
      <span className="flex items-center gap-1.5">
        <CategoryTag category={m.category} />
        <span className="min-w-0 truncate font-semibold">{m.title}</span>
      </span>
      {m.description && <span className="mt-1 line-clamp-2 whitespace-pre-line break-words text-sm text-sub">{m.description}</span>}
      <span className="mt-1 block text-xs text-sub">{materialMeta(m)}</span>
      {extra}
    </>
  )
}
