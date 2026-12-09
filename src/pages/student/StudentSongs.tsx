import { Link, useParams } from 'react-router-dom'
import { Card } from '../../components/Card'
import { EmptyState, ErrorState, SectionTitle, SkeletonCards } from '../../components/ui'
import { useStudentBootstrap } from '../../data/hooks'
import { formatKoreanDate } from '../../domain/date'
import { lessonDateLabel, sheetLabel, splitLinks } from '../../domain/songs'
import type { Song } from '../../domain/types'
import { useStudentDerived } from './useStudentData'

const extLink = { target: '_blank', rel: 'noopener noreferrer' } as const

function SongRow({ song, big = false }: { song: Song; big?: boolean }) {
  return (
    <li>
      <Link to={`/student/songs/${song.id}`} className="flex items-center gap-3 rounded-card bg-card p-4">
        {big && <span aria-hidden className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-primary-soft text-lg">♪</span>}
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5">
            {song.pinned && <span className="shrink-0 rounded-full bg-primary-soft px-1.5 py-0.5 text-[11px] font-semibold text-primary">고정</span>}
            <span className="truncate font-semibold">{song.title}</span>
          </span>
          <span className="block truncate text-sm text-sub">
            {[song.artist, lessonDateLabel(song.startDate)].filter(Boolean).join(' · ')}
          </span>
        </span>
        {song.sheets.length > 0 && <span className="shrink-0 text-xs text-sub">악보 {song.sheets.length}</span>}
        <span aria-hidden className="text-sub">›</span>
      </Link>
    </li>
  )
}

export function StudentSongs() {
  const q = useStudentBootstrap()
  const d = useStudentDerived(q.data)
  if (q.isPending) return <SkeletonCards count={3} />
  if (q.isError || !d || !q.data) return <ErrorState onRetry={() => q.refetch()} />
  const label = q.data.settings.labels.songs

  return (
    <div>
      <h1 className="sr-only">{label}</h1>
      {d.songs.upcoming.length > 0 && (
        <>
          <SectionTitle>다가오는 곡</SectionTitle>
          <ul className="space-y-2" aria-label="다가오는 곡">
            {d.songs.upcoming.map((s) => (
              <SongRow key={s.id} song={s} big />
            ))}
          </ul>
        </>
      )}

      <SectionTitle>이번 주</SectionTitle>
      {d.songs.thisWeek.length ? (
        <ul className="space-y-2" aria-label={`이번 주 ${label}`}>
          {d.songs.thisWeek.map((s) => (
            <SongRow key={s.id} song={s} big />
          ))}
        </ul>
      ) : (
        <EmptyState>이번 주 {label}이 아직 없어요.</EmptyState>
      )}

      <SectionTitle>지난 곡</SectionTitle>
      {d.songs.past.length ? (
        <ul className="space-y-2" aria-label="지난 곡">
          {d.songs.past.map((s) => (
            <SongRow key={s.id} song={s} />
          ))}
        </ul>
      ) : (
        <Card className="text-sm text-sub">지난 곡이 없어요.</Card>
      )}
    </div>
  )
}

export function StudentSongDetail() {
  const { id } = useParams()
  const q = useStudentBootstrap()
  if (q.isPending) return <SkeletonCards count={2} />
  if (q.isError || !q.data) return <ErrorState onRetry={() => q.refetch()} />
  const label = q.data.settings.labels.songs
  const song = q.data.songs.find((s) => s.id === id)

  const back = (
    <Link to="/student/songs" className="mb-2 inline-flex min-h-11 items-center text-sm text-sub">
      ‹ {label}
    </Link>
  )
  if (!song) {
    return (
      <div>
        {back}
        <EmptyState>곡을 찾을 수 없어요.</EmptyState>
      </div>
    )
  }

  return (
    <div>
      {back}
      <Card>
        <p className="text-xs font-semibold text-primary">
          {lessonDateLabel(song.startDate)}
          <span className="ml-1 font-normal text-sub">· {formatKoreanDate(song.startDate)}</span>
        </p>
        <h1 className="mt-1 text-[22px] font-bold leading-snug">{song.title}</h1>
        {song.artist && <p className="mt-0.5 text-sub">{song.artist}</p>}
        {song.body && (
          <p className="mt-4 whitespace-pre-line break-words text-[15px] leading-relaxed">
            {splitLinks(song.body).map((seg, i) =>
              seg.type === 'link' ? (
                <a key={i} href={seg.text} {...extLink} className="break-all text-scheduled underline">
                  {seg.text}
                </a>
              ) : (
                <span key={i}>{seg.text}</span>
              ),
            )}
          </p>
        )}
      </Card>

      {(song.sheets.length > 0 || song.videoUrl) && (
        <>
          <SectionTitle>악보 · 자료</SectionTitle>
          <div className="space-y-2">
            {song.sheets.map((sh, i) => (
              <a
                key={i}
                href={sh.url}
                {...extLink}
                className="flex min-h-14 items-center justify-between rounded-btn bg-primary px-5 font-semibold text-white active:brightness-95"
              >
                {sheetLabel(sh)}
                <span aria-hidden>↗</span>
              </a>
            ))}
            {song.videoUrl && (
              <a
                href={song.videoUrl}
                {...extLink}
                className="flex min-h-14 items-center justify-between rounded-btn bg-card px-5 font-semibold text-text"
              >
                참고 영상 보기
                <span aria-hidden>↗</span>
              </a>
            )}
          </div>
          <p className="mt-3 px-1 text-xs leading-relaxed text-sub">
            링크는 새 창에서 열려요. 내려받기는 열린 페이지에서 할 수 있어요.
          </p>
        </>
      )}
    </div>
  )
}
