import { useState } from 'react'
import { Fab } from '../../../components/Fab'
import { CategoryFilter, MaterialSummary, SearchBox, type CategoryFilterValue } from '../../../components/Library'
import { EmptyState, ErrorState, SkeletonCards } from '../../../components/ui'
import { useAdminData, useAdminDerived, type AdminDerived } from '../../../data/adminHooks'
import { filterMaterials } from '../../../domain/materials'
import type { Material } from '../../../domain/types'
import { MaterialFormSheet } from './MaterialFormSheet'

export function audienceLabel(m: Pick<Material, 'audience'>, d: AdminDerived): string {
  if (m.audience.type === 'all') return '전체 공개'
  const names = [...m.audience.groupIds.map((g) => d.groups.get(g)?.name ?? '(삭제된 반)'), ...m.audience.studentIds.map(d.nameOf)]
  return names.length > 2 ? `${names.slice(0, 2).join(', ')} 외 ${names.length - 2}` : names.join(', ')
}

/** 관리자 자료실 (SPEC 5.3): 목록·분류 필터·검색, 누르면 수정, + 로 추가 */
export default function AdminLibrary() {
  const q = useAdminData()
  const d = useAdminDerived(q.data)
  const [open, setOpen] = useState<{ material?: Material; key: number } | null>(null)
  const [category, setCategory] = useState<CategoryFilterValue>('all')
  const [query, setQuery] = useState('')

  if (q.isPending) return <SkeletonCards count={3} />
  if (q.isError || !d) return <ErrorState onRetry={() => q.refetch()} />
  const list = filterMaterials(d.db.materials, category, query)

  return (
    <div>
      <h1 className="sr-only">자료실</h1>
      <CategoryFilter value={category} onChange={setCategory} />
      <SearchBox value={query} onChange={setQuery} />
      <div className="mt-4">
        {list.length ? (
          <ul className="space-y-2 lg:grid lg:grid-cols-2 lg:gap-3 lg:space-y-0" aria-label="자료 목록">
            {list.map((m) => (
              <li key={m.id}>
                <button type="button" onClick={() => setOpen({ material: m, key: Date.now() })} className="block w-full rounded-card bg-card p-4 text-left">
                  <MaterialSummary m={m} extra={<span className="mt-1 block truncate text-xs text-brown">{audienceLabel(m, d)}</span>} />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState>{d.db.materials.length ? '조건에 맞는 자료가 없어요.' : '아직 자료가 없어요. + 버튼으로 추가해 주세요.'}</EmptyState>
        )}
      </div>
      <Fab label="자료 추가" onClick={() => setOpen({ key: Date.now() })} />
      {open && <MaterialFormSheet key={open.key} d={d} material={open.material} onClose={() => setOpen(null)} />}
    </div>
  )
}
