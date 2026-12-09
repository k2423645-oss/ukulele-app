import { useState } from 'react'
import { NavLink, useNavigate, useSearchParams } from 'react-router-dom'
import { Card } from '../../../components/Card'
import { Fab } from '../../../components/Fab'
import { btn } from '../../../components/Sheet'
import { Chip, inputCls, Segmented } from '../../../components/form'
import { Badge, EmptyState, ErrorState, SkeletonCards, type Tone } from '../../../components/ui'
import { useAdminData, useAdminDerived, type AdminDerived } from '../../../data/adminHooks'
import { formatDotDate } from '../../../domain/date'
import { studentColor } from '../../../domain/stats'
import type { Student, StudentStatus } from '../../../domain/types'
import { GroupsView } from './GroupsView'
import { PinResultSheet, STATUS_LABEL, StudentFormSheet } from './StudentSheets'

export const STATUS_TONE: Record<StudentStatus, Tone> = { active: 'done', paused: 'neutral', ended: 'cancelled' }

type Filter = 'all' | StudentStatus | 'low'
const FILTERS: { value: Filter; label: string }[] = [
  { value: 'all', label: '전체' },
  { value: 'active', label: '수강중' },
  { value: 'paused', label: '휴강' },
  { value: 'ended', label: '종료' },
  { value: 'low', label: '잔여 부족' },
]

/** 학생 탭: 상단 [학생 | 단체반] 전환 (주소 ?view=groups 로 유지 — 뒤로 가기·새로고침 대응) */
export default function AdminStudents() {
  const q = useAdminData()
  const d = useAdminDerived(q.data)
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const view = params.get('view') === 'groups' ? 'groups' : 'students'

  const toggle = (
    <Segmented
      label="학생 탭 보기"
      value={view}
      onChange={(v) => navigate(v === 'groups' ? '/admin/students?view=groups' : '/admin/students', { replace: true })}
      options={[
        { value: 'students', label: '학생' },
        { value: 'groups', label: '단체반' },
      ]}
    />
  )
  return (
    <div>
      <h1 className="sr-only">{view === 'groups' ? '단체반' : '학생'}</h1>
      <div className="rounded-xl bg-card p-1">{toggle}</div>
      {q.isPending ? (
        <div className="mt-3">
          <SkeletonCards count={3} />
        </div>
      ) : q.isError || !d ? (
        <div className="mt-3">
          <ErrorState onRetry={() => q.refetch()} />
        </div>
      ) : view === 'groups' ? (
        <GroupsView d={d} />
      ) : (
        <StudentsView d={d} />
      )}
    </div>
  )
}

function StudentsView({ d }: { d: AdminDerived }) {
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [adding, setAdding] = useState(false)
  const [created, setCreated] = useState<{ s: Student; pin: string } | null>(null)

  const qn = query.trim().toLowerCase()
  const list = d.db.students
    .filter((s) => !qn || s.name.toLowerCase().includes(qn) || s.loginId.toLowerCase().includes(qn))
    .filter((s) => (filter === 'all' ? true : filter === 'low' ? s.status !== 'ended' && d.isLow(s.id) : s.status === filter))
    .sort((a, b) => Number(a.status === 'ended') - Number(b.status === 'ended') || a.name.localeCompare(b.name, 'ko'))

  return (
    <div className="mt-3">
      <input
        type="search"
        aria-label="이름 검색"
        placeholder="이름으로 찾기"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        className={`${inputCls} bg-card`}
      />
      <div className="-mx-5 mt-3 flex gap-2 overflow-x-auto px-5 pb-1 lg:mx-0 lg:flex-wrap lg:px-0" role="group" aria-label="학생 필터">
        {FILTERS.map((f) => (
          <Chip key={f.value} selected={filter === f.value} onClick={() => setFilter(f.value)}>
            {f.label}
          </Chip>
        ))}
      </div>

      <div className="mb-2 mt-4 flex items-center justify-between px-1">
        <p className="text-sm text-sub">{list.length}명</p>
        {/* PC: 오른쪽 상세 칸을 가리지 않도록 + 버튼 대신 목록 위 버튼 */}
        <button type="button" className={`${btn.smallPrimary} hidden lg:inline-flex lg:items-center`} onClick={() => setAdding(true)}>
          + 학생 추가
        </button>
      </div>
      {list.length ? (
        <ul className="space-y-2" aria-label="학생 목록">
          {list.map((s) => {
            const c = d.counts.get(s.id)!
            const low = s.status !== 'ended' && d.isLow(s.id)
            return (
              <li key={s.id}>
                <NavLink
                  to={`/admin/students/${s.id}`}
                  className={({ isActive }) => `block rounded-card bg-card p-4 ${isActive ? 'ring-2 ring-primary' : ''}`}
                >
                  <div className="flex items-center gap-2">
                    <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ background: studentColor(s) }} />
                    <span className="font-bold">{s.name}</span>
                    {s.loginId !== s.name && <span className="text-xs text-sub">({s.loginId})</span>}
                    {s.gender && <span className="text-sm text-sub">{s.gender}</span>}
                    <span className="ml-auto flex gap-1">
                      {low && <Badge tone="warn">회차 충전 필요</Badge>}
                      <Badge tone={STATUS_TONE[s.status]}>{STATUS_LABEL[s.status]}</Badge>
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-sub">등록일 {formatDotDate(s.registeredAt)}</p>
                  <p className="mt-2 text-sm">
                    수업 {c.lessonCount}회 · 충전 {c.charged}회 · 사용 {c.used}회 ·{' '}
                    <strong className={c.remaining < 0 ? 'text-primary' : ''}>잔여 {c.remaining}회</strong>
                  </p>
                </NavLink>
              </li>
            )
          })}
        </ul>
      ) : d.db.students.length ? (
        <Card className="text-sm text-sub">조건에 맞는 학생이 없어요.</Card>
      ) : (
        <EmptyState>아직 학생이 없어요. + 버튼으로 추가해 주세요.</EmptyState>
      )}

      <div className="lg:hidden">
        <Fab label="학생 추가" onClick={() => setAdding(true)} />
      </div>
      {adding && <StudentFormSheet d={d} onClose={() => setAdding(false)} onCreated={(s, pin) => setCreated({ s, pin })} />}
      {created && <PinResultSheet name={created.s.name} pin={created.pin} onClose={() => setCreated(null)} />}
    </div>
  )
}
