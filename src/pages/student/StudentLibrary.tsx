import { useState } from 'react'
import { CategoryFilter, MaterialSummary, SearchBox, type CategoryFilterValue } from '../../components/Library'
import { EmptyState, ErrorState, SkeletonCards } from '../../components/ui'
import { useStudentBootstrap } from '../../data/hooks'
import { filterMaterials } from '../../domain/materials'
import type { Material } from '../../domain/types'

const ext = { target: '_blank', rel: 'noopener noreferrer' } as const

/** 자료 한 줄: 누르면 PDF(없으면 링크)를 새 탭으로. PDF·링크가 둘 다 있으면 아래에 "링크 열기" */
function Item({ m }: { m: Material }) {
  const main = m.file?.url || m.link
  const second = m.file && m.link ? m.link : null
  const body = (
    <span className="flex items-start gap-3">
      <span className="min-w-0 flex-1">
        <MaterialSummary m={m} />
      </span>
      {main && (
        <span className="mt-0.5 shrink-0 text-sm font-semibold text-primary" aria-hidden>
          {m.file ? 'PDF ↗' : '열기 ↗'}
        </span>
      )}
    </span>
  )
  return (
    <li className="rounded-card bg-card">
      {main ? (
        <a href={main} {...ext} className="block p-4" aria-label={`${m.title} ${m.file ? 'PDF 열기' : '링크 열기'}`}>
          {body}
        </a>
      ) : (
        <div className="p-4">{body}</div>
      )}
      {second && (
        <a href={second} {...ext} className="-mt-2 flex min-h-11 items-center px-4 pb-2 text-sm font-medium text-brown underline underline-offset-2">
          링크 열기 ↗
        </a>
      )}
    </li>
  )
}

/** 학생 자료실 (SPEC 5.2): 공개 대상인 자료만 (학생 파일에 들어 있는 것), 분류 필터·검색 */
export default function StudentLibrary() {
  const q = useStudentBootstrap()
  const [category, setCategory] = useState<CategoryFilterValue>('all')
  const [query, setQuery] = useState('')
  if (q.isPending) return <SkeletonCards count={3} />
  if (q.isError || !q.data) return <ErrorState onRetry={() => q.refetch()} />
  const all = q.data.materials ?? []
  const list = filterMaterials(all, category, query)

  return (
    <div>
      <h1 className="sr-only">자료실</h1>
      <CategoryFilter value={category} onChange={setCategory} />
      <SearchBox value={query} onChange={setQuery} />
      <div className="mt-4">
        {list.length ? (
          <ul className="space-y-2" aria-label="자료 목록">
            {list.map((m) => (
              <Item key={m.id} m={m} />
            ))}
          </ul>
        ) : (
          <EmptyState>{all.length ? '조건에 맞는 자료가 없어요.' : '아직 자료가 없어요. 선생님이 올리면 여기에 보여요.'}</EmptyState>
        )}
      </div>
      {list.some((m) => m.file) && <p className="mt-3 px-1 text-xs leading-relaxed text-sub">PDF 는 새 창(구글 드라이브)에서 열려요. 내려받기는 열린 화면에서 할 수 있어요.</p>}
      {/* 선생님 요청: 목록이 비어 있어도 항상 */}
      <p className="mt-2 px-1 text-xs font-semibold leading-relaxed text-primary">무단 배포 및 복제는 삼가 부탁드립니다.</p>
    </div>
  )
}
