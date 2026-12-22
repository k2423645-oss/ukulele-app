import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { btn, ConfirmSheet, Sheet } from '../../../components/Sheet'
import { useToast } from '../../../components/Toast'
import { Chip, Field, inputCls, Segmented, textareaCls } from '../../../components/form'
import { api } from '../../../data'
import { useAdminAction, type AdminDerived } from '../../../data/adminHooks'
import { libraryApi, libraryUploadEnabled, type UploadStage } from '../../../data/library'
import { useRequestsKey } from '../../../data/requestsQueries'
import { OpError } from '../../../domain/errors'
import { CATEGORY_LABEL, fileProblem, formatBytes, isValidLinkUrl, MATERIAL_CATEGORIES, MATERIAL_LIMITS } from '../../../domain/materials'
import { studentColor } from '../../../domain/stats'
import type { Material, MaterialCategory, MaterialFile } from '../../../domain/types'

const badUrl = (u: string) => u.trim() !== '' && !isValidLinkUrl(u)
const errText = (e: unknown, fallback: string) => (e instanceof OpError ? e.message : fallback)

/** 올리기 진행: 파일 읽기(%) → 드라이브에 올리는 중(경과 초) */
function UploadProgress({ stage, seconds }: { stage: UploadStage; seconds: number }) {
  const reading = stage.stage === 'reading'
  return (
    <div role="status" aria-label="올리기 진행" className="mt-2 rounded-xl bg-bg p-3">
      <p className="flex justify-between text-sm font-medium">
        <span>{reading ? '파일 읽는 중' : '드라이브에 올리는 중…'}</span>
        <span className="text-sub">{reading ? `${stage.percent}%` : `${seconds}초`}</span>
      </p>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-black/5">
        {reading ? (
          <div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${stage.percent}%` }} />
        ) : (
          <div className="h-full w-1/3 animate-[upload_1.2s_ease-in-out_infinite] rounded-full bg-primary" />
        )}
      </div>
      {!reading && <p className="mt-1.5 text-xs text-sub">큰 파일은 몇십 초 걸릴 수 있어요. 창을 닫지 말아 주세요.</p>}
    </div>
  )
}

/**
 * 자료 추가·수정 (SPEC 5.3·7.6): 제목·분류·설명·PDF(구글 드라이브)·링크·공개 대상·등록일.
 * PDF 는 고르면 바로 드라이브에 올리고(관리자 키 필요), 저장하면 목록(admin.enc)에 파일 정보만 넣는다.
 * - 저장하지 않고 닫거나 다른 파일로 바꾸면, 이번에 올린 파일은 드라이브 휴지통으로
 * - 저장할 때 원래 파일을 빼거나 바꿨으면 원래 파일도 휴지통으로
 * - 삭제하면 드라이브 파일을 먼저 휴지통으로 보낸 뒤 목록에서 지운다
 */
export function MaterialFormSheet({ d, material, onClose }: { d: AdminDerived; material?: Material; onClose: () => void }) {
  const run = useAdminAction()
  const toast = useToast()
  const adminKey = useRequestsKey().data ?? null
  const [title, setTitle] = useState(material?.title ?? '')
  const [category, setCategory] = useState<MaterialCategory>(material?.category ?? 'sheet')
  const [description, setDescription] = useState(material?.description ?? '')
  const [link, setLink] = useState(material?.link ?? '')
  const [date, setDate] = useState(material?.date ?? d.today)
  const [file, setFile] = useState<MaterialFile | null>(material?.file ?? null)
  const [audienceType, setAudienceType] = useState<'all' | 'selected'>(material?.audience.type ?? 'all')
  const [studentIds, setStudentIds] = useState<string[]>(material?.audience.studentIds ?? [])
  const [groupIds, setGroupIds] = useState<string[]>(material?.audience.groupIds ?? [])
  const [stage, setStage] = useState<UploadStage | null>(null)
  const [seconds, setSeconds] = useState(0)
  const [fileError, setFileError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [confirmDel, setConfirmDel] = useState(false)
  /** 이번에 올린 파일들 (저장 안 하면 휴지통으로) */
  const uploaded = useRef<MaterialFile[]>([])
  const closed = useRef(false)
  const uploading = stage !== null && stage.stage !== 'done'

  useEffect(() => {
    if (!uploading || stage?.stage !== 'uploading') return
    const started = Date.now()
    setSeconds(0)
    const t = setInterval(() => setSeconds(Math.round((Date.now() - started) / 1000)), 1000)
    return () => clearInterval(t)
  }, [uploading, stage?.stage])

  const trash = (files: MaterialFile[]) => {
    if (!adminKey || !libraryUploadEnabled) return
    for (const f of files) void libraryApi.remove(adminKey, f.id).catch(() => {}) // 못 지우면 드라이브에 남을 뿐
  }
  const close = () => {
    closed.current = true
    trash(uploaded.current)
    onClose()
  }

  const pick = async (f: File | undefined) => {
    setFileError(null)
    if (!f) return
    const problem = fileProblem(f) // 10MB·PDF 는 올리기 전에
    if (problem) return setFileError(problem)
    if (!adminKey) return setFileError('설정에서 신청곡 관리자 키를 먼저 넣어 주세요.')
    try {
      const up = await libraryApi.upload(adminKey, f, setStage)
      if (closed.current) return trash([up]) // 올리는 사이에 닫았으면
      uploaded.current.push(up)
      setFile(up)
      if (!title.trim()) setTitle(f.name.replace(/\.pdf$/i, '').slice(0, MATERIAL_LIMITS.title))
      toast('PDF 를 올렸어요')
    } catch (e) {
      setFileError(errText(e, 'PDF 를 올리지 못했어요. 다시 시도해 주세요.'))
    } finally {
      setStage(null)
    }
  }

  const save = async () => {
    setBusy(true)
    const r = await run((t) =>
      api.saveMaterial(t, material?.id ?? null, {
        title,
        category,
        description,
        file,
        link,
        date,
        audience: { type: audienceType, studentIds: audienceType === 'all' ? [] : studentIds, groupIds: audienceType === 'all' ? [] : groupIds },
      }),
    )
    setBusy(false)
    if (!r.ok) return
    // 쓰지 않게 된 파일: 이번에 올렸다가 바꾼 것 + 원래 파일을 빼거나 바꾼 경우
    const unused = uploaded.current.filter((u) => u.id !== file?.id)
    if (material?.file && material.file.id !== file?.id) unused.push(material.file)
    uploaded.current = []
    trash(unused)
    closed.current = true
    onClose()
  }

  const del = async () => {
    setBusy(true)
    if (material?.file && libraryUploadEnabled) {
      if (!adminKey) {
        setBusy(false)
        return toast('드라이브 파일을 지우려면 설정에서 신청곡 관리자 키를 먼저 넣어 주세요.', 'error')
      }
      try {
        await libraryApi.remove(adminKey, material.file.id)
      } catch (e) {
        setBusy(false)
        return toast(errText(e, '드라이브 파일을 지우지 못했어요. 다시 시도해 주세요.'), 'error')
      }
    }
    const r = await run((t) => api.deleteMaterial(t, material!.id), '삭제했어요')
    setBusy(false)
    if (r.ok) {
      trash(uploaded.current.filter((u) => u.id !== material?.file?.id))
      closed.current = true
      onClose()
    }
  }

  const toggle = (xs: string[], set: (v: string[]) => void, id: string) => set(xs.includes(id) ? xs.filter((x) => x !== id) : [...xs, id])

  return (
    <>
      <Sheet
        open={!confirmDel}
        onClose={close}
        title={material ? '자료 수정' : '자료 추가'}
        footer={
          <div className={material ? 'grid grid-cols-[1fr_2fr] gap-2' : ''}>
            {material && (
              <button type="button" className={btn.secondary} disabled={busy || uploading} onClick={() => setConfirmDel(true)}>
                삭제
              </button>
            )}
            <button type="button" className={btn.primary} disabled={busy || uploading || !title.trim() || badUrl(link)} onClick={save}>
              {busy ? '저장 중…' : uploading ? '올리는 중…' : '저장'}
            </button>
          </div>
        }
      >
        <Field label="제목" htmlFor="mt-title">
          <input id="mt-title" value={title} maxLength={MATERIAL_LIMITS.title} onChange={(e) => setTitle(e.target.value)} className={inputCls} placeholder="예: 소문의 낙원 악보" />
        </Field>
        <Field label="분류">
          <Segmented label="분류" value={category} onChange={setCategory} options={MATERIAL_CATEGORIES.map((c) => ({ value: c, label: CATEGORY_LABEL[c] }))} />
        </Field>
        <Field label="설명 (선택)" htmlFor="mt-desc" hint="https:// 주소는 학생 화면에서 링크로 바뀌어요.">
          <textarea id="mt-desc" rows={3} maxLength={MATERIAL_LIMITS.description} value={description} onChange={(e) => setDescription(e.target.value)} className={textareaCls} />
        </Field>

        <div className="field mt-4">
          <span className="mb-1.5 block text-sm font-medium text-sub">PDF 파일 (선택, 10MB 까지)</span>
          {file && (
            <div className="flex items-center gap-2 rounded-xl bg-bg p-3" aria-label="올린 PDF">
              <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-xs font-bold text-primary">
                PDF
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold">{file.name}</span>
                <span className="block text-xs text-sub">{formatBytes(file.size)} · 링크가 있는 모든 사용자 보기</span>
              </span>
              <a href={file.url} target="_blank" rel="noopener noreferrer" className="flex min-h-11 shrink-0 items-center px-1 text-sm font-medium text-brown">
                열기 ↗
              </a>
              <button type="button" onClick={() => setFile(null)} disabled={uploading} className="min-h-11 shrink-0 px-1 text-sm text-sub">
                빼기
              </button>
            </div>
          )}
          {libraryUploadEnabled ? (
            adminKey ? (
              <>
                <label className={`${btn.small} mt-2 flex w-full cursor-pointer items-center justify-center ${uploading ? 'pointer-events-none opacity-50' : ''}`}>
                  {file ? '다른 PDF 로 바꾸기' : 'PDF 선택해서 올리기'}
                  <input
                    type="file"
                    accept="application/pdf,.pdf"
                    aria-label="PDF 파일"
                    className="sr-only"
                    disabled={uploading}
                    onChange={(e) => {
                      void pick(e.target.files?.[0])
                      e.target.value = '' // 같은 파일을 다시 골라도 동작하게
                    }}
                  />
                </label>
                <p className="mt-1.5 text-xs leading-relaxed text-sub">선생님 구글 드라이브 "KIMSISO 자료실" 폴더에 저장되고, 링크가 있는 사람은 누구나 볼 수 있어요.</p>
              </>
            ) : (
              <p className="mt-2 rounded-xl bg-bg px-3 py-2.5 text-sm">
                PDF 를 올리려면{' '}
                <Link to="/admin/settings" className="font-semibold text-primary underline underline-offset-2">
                  설정
                </Link>
                에서 신청곡 관리자 키를 먼저 넣어 주세요.
              </p>
            )
          ) : (
            <p className="mt-2 rounded-xl bg-bg px-3 py-2.5 text-sm text-sub">PDF 올리기는 구글 Apps Script(신청곡 주소)를 연결하면 쓸 수 있어요. 링크는 지금도 넣을 수 있어요.</p>
          )}
          {stage && stage.stage !== 'done' && <UploadProgress stage={stage} seconds={seconds} />}
          {fileError && (
            <p role="alert" className="mt-2 text-sm text-warn">
              {fileError}
            </p>
          )}
        </div>

        <Field label="링크 (선택)" htmlFor="mt-link" hint={badUrl(link) ? undefined : '다른 곳의 구글드라이브 파일이면 공유 → 일반 액세스 "링크가 있는 모든 사용자 · 뷰어"로 해 주세요. 링크를 아는 사람은 로그인 없이도 볼 수 있어요.'}>
          <input
            id="mt-link"
            type="url"
            inputMode="url"
            value={link}
            maxLength={MATERIAL_LIMITS.link}
            onChange={(e) => setLink(e.target.value)}
            placeholder="https://"
            aria-invalid={badUrl(link)}
            className={`${inputCls} ${badUrl(link) ? 'ring-2 ring-warn' : ''}`}
          />
        </Field>
        {badUrl(link) && (
          <p role="alert" className="mt-1 text-xs text-warn">
            링크 주소를 확인해 주세요. https:// 로 시작해야 해요.
          </p>
        )}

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
              .filter((s) => s.status !== 'ended' || studentIds.includes(s.id))
              .map((s) => (
                <Chip key={s.id} selected={studentIds.includes(s.id)} onClick={() => toggle(studentIds, setStudentIds, s.id)} color={studentColor(s)}>
                  {s.name}
                  {s.loginId !== s.name && <span className="text-xs opacity-70">({s.loginId})</span>}
                </Chip>
              ))}
          </div>
        )}

        <Field label="등록일" htmlFor="mt-date" hint="목록은 등록일 최신순이에요.">
          <input id="mt-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} className={inputCls} />
        </Field>
      </Sheet>
      <ConfirmSheet
        open={confirmDel}
        onClose={() => setConfirmDel(false)}
        title="자료를 삭제할까요?"
        message={material?.file ? '학생 화면에서도 사라지고, 드라이브의 PDF 는 휴지통으로 가요.' : '학생 화면에서도 사라지고 되돌릴 수 없어요.'}
        confirmLabel="삭제"
        onConfirm={del}
        busy={busy}
      />
    </>
  )
}
