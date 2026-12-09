import { useState } from 'react'
import { btn, ConfirmSheet, Sheet } from '../../../components/Sheet'
import { Chip, Field, inputCls, Segmented, textareaCls, Toggle } from '../../../components/form'
import { api } from '../../../data'
import { useAdminAction, type AdminDerived } from '../../../data/adminHooks'
import { isValidLinkUrl } from '../../../domain/songs'
import { studentColor } from '../../../domain/stats'
import type { Song } from '../../../domain/types'

const badUrl = (u: string) => u.trim() !== '' && !isValidLinkUrl(u)

/** 레슨곡 추가·수정 (악보는 링크만, SPEC 6장) */
export function SongFormSheet({ d, song, onClose }: { d: AdminDerived; song?: Song; onClose: () => void }) {
  const run = useAdminAction()
  const [startDate, setStartDate] = useState(song?.startDate ?? d.today)
  const [title, setTitle] = useState(song?.title ?? '')
  const [artist, setArtist] = useState(song?.artist ?? '')
  const [body, setBody] = useState(song?.body ?? '')
  const [sheets, setSheets] = useState(song?.sheets.length ? song.sheets : [{ name: '악보', url: '' }])
  const [videoUrl, setVideoUrl] = useState(song?.videoUrl ?? '')
  const [audienceType, setAudienceType] = useState<'all' | 'selected'>(song?.audience.type ?? 'all')
  const [studentIds, setStudentIds] = useState<string[]>(song?.audience.studentIds ?? [])
  const [groupIds, setGroupIds] = useState<string[]>(song?.audience.groupIds ?? [])
  const [pinned, setPinned] = useState(!!song?.pinned)
  const [showHelp, setShowHelp] = useState(false)
  const [busy, setBusy] = useState(false)
  const [confirmDel, setConfirmDel] = useState(false)
  const label = d.db.settings.labels.songs

  const toggle = (xs: string[], set: (v: string[]) => void, id: string) => set(xs.includes(id) ? xs.filter((x) => x !== id) : [...xs, id])
  const setSheet = (i: number, patch: Partial<{ name: string; url: string }>) => setSheets((xs) => xs.map((x, j) => (j === i ? { ...x, ...patch } : x)))

  const save = async () => {
    setBusy(true)
    const r = await run((t) =>
      api.saveSong(t, song?.id ?? null, {
        startDate,
        title,
        artist,
        body,
        sheets,
        videoUrl,
        audience: { type: audienceType, studentIds: audienceType === 'all' ? [] : studentIds, groupIds: audienceType === 'all' ? [] : groupIds },
        pinned,
      }),
    )
    setBusy(false)
    if (r.ok) onClose()
  }
  const del = async () => {
    setBusy(true)
    const r = await run((t) => api.deleteSong(t, song!.id), '삭제했어요')
    setBusy(false)
    if (r.ok) onClose()
  }

  return (
    <>
      <Sheet
        open={!confirmDel}
        onClose={onClose}
        title={song ? `${label} 수정` : `${label} 추가`}
        footer={
          <div className={song ? 'grid grid-cols-[1fr_2fr] gap-2' : ''}>
            {song && (
              <button type="button" className={btn.secondary} disabled={busy} onClick={() => setConfirmDel(true)}>
                삭제
              </button>
            )}
            <button type="button" className={btn.primary} disabled={busy || !title.trim()} onClick={save}>
              {busy ? '저장 중…' : '저장'}
            </button>
          </div>
        }
      >
        <Field label="수업 날짜" htmlFor="sg-date" hint={`학생 화면에 "M/D 수업용"으로 보이고 정렬에 쓰여요. 저장하면 바로 공개돼요.`}>
          <input id="sg-date" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className={inputCls} />
        </Field>
        <div className="mt-4 grid grid-cols-2 gap-3">
          <Field label="제목" htmlFor="sg-title">
            <input id="sg-title" value={title} onChange={(e) => setTitle(e.target.value)} className={inputCls} />
          </Field>
          <Field label="아티스트" htmlFor="sg-artist">
            <input id="sg-artist" value={artist} onChange={(e) => setArtist(e.target.value)} className={inputCls} />
          </Field>
        </div>
        <Field label="내용" htmlFor="sg-body" hint="https:// 주소는 학생 화면에서 링크로 바뀌어요.">
          <textarea id="sg-body" rows={3} value={body} onChange={(e) => setBody(e.target.value)} className={textareaCls} />
        </Field>

        <div className="mt-4">
          <div className="mb-1.5 flex items-center justify-between">
            <span className="text-sm font-medium text-sub">악보 링크</span>
            <button type="button" onClick={() => setShowHelp((v) => !v)} aria-expanded={showHelp} className="min-h-9 text-xs font-medium text-brown">
              공유 설정 도움말
            </button>
          </div>
          {showHelp && (
            <div className="mb-3 space-y-1.5 rounded-xl bg-primary-soft px-3 py-2.5 text-xs leading-relaxed text-text">
              <p>
                구글드라이브: 파일 → 공유 → 일반 액세스 <strong>"링크가 있는 모든 사용자" · 뷰어</strong>
              </p>
              <p>학생이 "권한 필요" 화면을 보면 대부분 이 설정 누락이에요.</p>
              <p>링크를 아는 사람은 앱 로그인 없이도 악보를 볼 수 있어요.</p>
            </div>
          )}
          <ul className="space-y-2">
            {sheets.map((sh, i) => (
              <li key={i} className="rounded-xl bg-bg p-2">
                <div className="grid grid-cols-[1fr_auto] gap-2">
                  <input
                    aria-label={`링크 ${i + 1} 이름`}
                    value={sh.name}
                    onChange={(e) => setSheet(i, { name: e.target.value })}
                    placeholder="이름 (악보, 타브, 코드표…)"
                    className={`${inputCls} h-10 bg-card`}
                  />
                  <button
                    type="button"
                    aria-label={`링크 ${i + 1} 삭제`}
                    onClick={() => setSheets((xs) => xs.filter((_, j) => j !== i))}
                    className="flex size-10 items-center justify-center text-xl text-sub"
                  >
                    ×
                  </button>
                </div>
                <input
                  aria-label={`링크 ${i + 1} 주소`}
                  type="url"
                  inputMode="url"
                  value={sh.url}
                  onChange={(e) => setSheet(i, { url: e.target.value })}
                  placeholder="https://drive.google.com/…"
                  aria-invalid={badUrl(sh.url)}
                  className={`${inputCls} mt-2 h-10 bg-card ${badUrl(sh.url) ? 'ring-2 ring-warn' : ''}`}
                />
                {badUrl(sh.url) && (
                  <p role="alert" className="mt-1 text-xs text-warn">
                    링크 주소를 확인해 주세요. https:// 로 시작해야 해요.
                  </p>
                )}
              </li>
            ))}
          </ul>
          <button type="button" onClick={() => setSheets((xs) => [...xs, { name: '', url: '' }])} className={`${btn.small} mt-2 w-full`}>
            + 링크 추가
          </button>
          <p className="mt-1.5 text-xs text-sub">이름을 비우면 "Google Drive 링크"처럼 주소로 표시돼요.</p>
        </div>

        <Field label="참고 영상 링크" htmlFor="sg-video">
          <input
            id="sg-video"
            type="url"
            inputMode="url"
            value={videoUrl}
            onChange={(e) => setVideoUrl(e.target.value)}
            placeholder="https://youtu.be/…"
            aria-invalid={badUrl(videoUrl)}
            className={`${inputCls} ${badUrl(videoUrl) ? 'ring-2 ring-warn' : ''}`}
          />
        </Field>

        <Field label="공개 대상">
          <Segmented
            label="공개 대상"
            value={audienceType}
            onChange={setAudienceType}
            options={[
              { value: 'all', label: '전체' },
              { value: 'selected', label: '학생·단체반 선택' },
            ]}
          />
        </Field>
        {audienceType === 'selected' && (
          <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="공개할 학생·단체반">
            {d.db.groups
              .filter((g) => g.status === 'active' || groupIds.includes(g.id))
              .map((g) => (
              <Chip key={g.id} selected={groupIds.includes(g.id)} onClick={() => toggle(groupIds, setGroupIds, g.id)} color="#561415">
                {g.name}
              </Chip>
            ))}
            {d.db.students
              .filter((s) => s.status !== 'ended')
              .map((s) => (
                <Chip key={s.id} selected={studentIds.includes(s.id)} onClick={() => toggle(studentIds, setStudentIds, s.id)} color={studentColor(s)}>
                  {s.name}
                  {s.loginId !== s.name && <span className="text-xs opacity-70">({s.loginId})</span>}
                </Chip>
              ))}
          </div>
        )}

        <div className="mt-5 flex items-center justify-between rounded-xl bg-bg px-3.5 py-3">
          <span>
            <span className="block font-medium">상단 고정</span>
            <span className="text-xs text-sub">날짜가 지나도 "이번 주" 맨 위에 보여요</span>
          </span>
          <Toggle checked={pinned} onChange={setPinned} label="상단 고정" />
        </div>
      </Sheet>
      <ConfirmSheet open={confirmDel} onClose={() => setConfirmDel(false)} title="곡을 삭제할까요?" message="학생 화면에서도 사라지고 되돌릴 수 없어요." confirmLabel="삭제" onConfirm={del} busy={busy} />
    </>
  )
}
