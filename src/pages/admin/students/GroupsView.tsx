import { useState } from 'react'
import { Fab } from '../../../components/Fab'
import { Badge, EmptyState } from '../../../components/ui'
import type { AdminDerived } from '../../../data/adminHooks'
import { futureGroupSessions } from '../../../domain/ops'
import type { Group } from '../../../domain/types'
import { GroupFormSheet } from './GroupSheets'

/** 단체반 목록 (학생 탭의 [단체반] 보기) */
export function GroupsView({ d }: { d: AdminDerived }) {
  const [open, setOpen] = useState<{ group?: Group; key: number } | null>(null)
  const list = [...d.db.groups].sort((a, b) => Number(a.status === 'inactive') - Number(b.status === 'inactive') || a.name.localeCompare(b.name, 'ko'))

  return (
    <div>
      <p className="mb-2 mt-4 px-1 text-sm text-sub">{list.length}개 반</p>
      {list.length ? (
        <ul className="space-y-2 lg:grid lg:grid-cols-2 lg:gap-3 lg:space-y-0" aria-label="단체반 목록">
          {list.map((g) => {
            const upcoming = futureGroupSessions(d.db, g.id, d.today).length
            return (
              <li key={g.id}>
                <button type="button" onClick={() => setOpen({ group: g, key: Date.now() })} className="block w-full rounded-card bg-card p-4 text-left">
                  <span className="flex items-center gap-2">
                    <span className={`font-bold ${g.status === 'inactive' ? 'text-sub' : ''}`}>{g.name}</span>
                    <span className="text-sm text-sub">{g.studentIds.length}명</span>
                    {g.status === 'inactive' && (
                      <span className="ml-auto">
                        <Badge tone="cancelled">사용 안 함</Badge>
                      </span>
                    )}
                  </span>
                  <span className="mt-1 block truncate text-sm">
                    {g.studentIds
                      .map((id) => {
                        const s = d.students.get(id)
                        // 동명이인 구분: 아이디가 이름과 다르면 함께 표시
                        return s && s.loginId !== s.name ? `${s.name}(${s.loginId})` : d.nameOf(id)
                      })
                      .join(', ')}
                  </span>
                  <span className="mt-1 block text-xs text-sub">
                    {upcoming ? `예정 일정 ${upcoming}건` : '예정 일정 없음'}
                    {g.memo && ` · ${g.memo}`}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      ) : (
        <EmptyState>아직 단체반이 없어요. + 버튼으로 추가해 주세요.</EmptyState>
      )}
      <Fab label="단체반 추가" onClick={() => setOpen({ key: Date.now() })} />
      {open && <GroupFormSheet key={open.key} d={d} group={open.group} onClose={() => setOpen(null)} />}
    </div>
  )
}
