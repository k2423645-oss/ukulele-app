import { useState } from 'react'
import { Fab } from '../../../components/Fab'
import { Badge, EmptyState, ErrorState, SkeletonCards } from '../../../components/ui'
import { useAdminData, useAdminDerived, type AdminDerived } from '../../../data/adminHooks'
import { lessonDateLabel } from '../../../domain/songs'
import type { Song } from '../../../domain/types'
import { SongFormSheet } from './SongFormSheet'

function audienceLabel(s: Song, d: AdminDerived): string {
  if (s.audience.type === 'all') return '전체 공개'
  const names = [...s.audience.groupIds.map((g) => d.groups.get(g)?.name ?? '(삭제된 반)'), ...s.audience.studentIds.map(d.nameOf)]
  return names.length > 2 ? `${names.slice(0, 2).join(', ')} 외 ${names.length - 2}` : names.join(', ')
}

export default function AdminSongs() {
  const q = useAdminData()
  const d = useAdminDerived(q.data)
  const [open, setOpen] = useState<{ song?: Song; key: number } | null>(null)

  if (q.isPending) return <SkeletonCards count={3} />
  if (q.isError || !d) return <ErrorState onRetry={() => q.refetch()} />
  const label = d.db.settings.labels.songs
  const list = [...d.db.songs].sort(
    (a, b) => Number(!!b.pinned) - Number(!!a.pinned) || b.startDate.localeCompare(a.startDate) || (b.createdAt ?? '').localeCompare(a.createdAt ?? ''),
  )

  return (
    <div>
      <h1 className="sr-only">{label}</h1>
      {list.length ? (
        <ul className="space-y-2 lg:grid lg:grid-cols-2 lg:gap-3 lg:space-y-0" aria-label={`${label} 목록`}>
          {list.map((s) => (
            <li key={s.id}>
              <button type="button" onClick={() => setOpen({ song: s, key: Date.now() })} className="flex w-full items-center gap-3 rounded-card bg-card p-4 text-left">
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5">
                    {s.pinned && <Badge tone="primary">고정</Badge>}
                    <span className="truncate font-semibold">{s.title}</span>
                  </span>
                  <span className="block truncate text-sm text-sub">{[s.artist, lessonDateLabel(s.startDate)].filter(Boolean).join(' · ')}</span>
                  <span className="mt-1 block truncate text-xs text-brown">{audienceLabel(s, d)}</span>
                </span>
                <span className="shrink-0 text-xs text-sub">링크 {s.sheets.length + (s.videoUrl ? 1 : 0)}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState>아직 {label}이 없어요. + 버튼으로 추가해 주세요.</EmptyState>
      )}
      <Fab label={`${label} 추가`} onClick={() => setOpen({ key: Date.now() })} />
      {open && <SongFormSheet key={open.key} d={d} song={open.song} onClose={() => setOpen(null)} />}
    </div>
  )
}
