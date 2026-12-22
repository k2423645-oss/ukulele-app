import { useEffect, useState, type FormEvent } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { Field, inputCls, Segmented } from '../components/form'
import { JsonFilesInput } from '../components/JsonFilesInput'
import { btn } from '../components/Sheet'
import { api } from '../data'
import type { ImportFiles } from '../data/adapter'
import { sameLoginId } from '../domain/auth'
import { MIN_ADMIN_PASSWORD } from '../domain/crypto'
import { OpError } from '../domain/errors'
import { githubTokenProblem } from '../domain/githubToken'
import { DEFAULT_SETTINGS } from '../domain/settings'

type Source = 'empty' | 'import'

/** 빈 데이터: 학생·단체반·일정·기록·충전·자료실 0건 + 기본 설정 */
const emptyFiles = (): ImportFiles => ({
  students: [],
  groups: [],
  sessions: [],
  lessonLogs: [],
  credits: [],
  materials: [],
  settings: structuredClone(DEFAULT_SETTINGS),
})

/**
 * 처음 설정 (GitHub 전용 모드, SPEC 7.4): 관리자 계정 + GitHub 토큰 + 시작할 데이터 → 암호화해서 업로드
 * 시작할 데이터: 빈 데이터(기본) 또는 엑셀 변환 파일. 엑셀 가져오기는 나중에 설정 → 데이터 가져오기로도 할 수 있다.
 */
export default function Setup() {
  const [adminId, setAdminId] = useState('')
  const [password, setPassword] = useState('')
  const [password2, setPassword2] = useState('')
  const [githubToken, setGithubToken] = useState('')
  const [source, setSource] = useState<Source>('empty')
  const [files, setFiles] = useState<ImportFiles | null>(null)
  const [fileError, setFileError] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [progress, setProgress] = useState<string | null>(null)
  const [done, setDone] = useState<{ students: number; source: Source } | null>(null)
  const [already, setAlready] = useState(false)

  useEffect(() => {
    api.github?.isSetUp().then(setAlready, () => {})
  }, [])

  if (!api.github) return <Navigate to="/login" replace />

  const importing = source === 'import'
  const studentIds = importing && Array.isArray(files?.students) ? (files.students as { loginId?: string }[]).map((s) => s.loginId ?? '') : []
  const problems = [
    !adminId.trim() && '관리자 아이디를 입력해 주세요.',
    adminId.trim() && studentIds.some((s) => sameLoginId(s, adminId)) && '학생 아이디와 같은 관리자 아이디는 쓸 수 없어요.',
    password.length < MIN_ADMIN_PASSWORD && `관리자 비밀번호는 ${MIN_ADMIN_PASSWORD}자 이상이어야 해요.`,
    password2 !== password && '두 비밀번호가 달라요.',
    githubTokenProblem(githubToken),
    importing && !files && '변환기 결과 파일을 선택해 주세요.',
  ].filter(Boolean) as string[]

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (problems.length) return setError(problems[0])
    setError(null)
    setProgress('준비하는 중…')
    try {
      const r = await api.github!.setup({ adminId, password, githubToken, files: importing ? files! : emptyFiles() }, (d, t) =>
        setProgress(`학생 파일 열쇠 만드는 중… ${d}/${t}`),
      )
      setDone({ students: r.students, source })
    } catch (err) {
      setError(err instanceof OpError ? err.message : '설정하지 못했어요. 다시 시도해 주세요.')
    } finally {
      setProgress(null)
    }
  }

  const shell = (children: React.ReactNode) => (
    <div className="mx-auto min-h-dvh max-w-[480px] bg-card px-6 py-10">
      <div className="flex items-center gap-2">
        <img src="./logo.png" alt="" className="size-10 object-contain" />
        <h1 className="text-xl font-bold text-brown">처음 설정하기</h1>
      </div>
      {children}
    </div>
  )

  if (done !== null)
    return shell(
      <div className="mt-8 space-y-4" role="status">
        <p className="text-lg font-semibold">설정을 마쳤어요.</p>
        {done.source === 'empty' ? (
          <p className="text-[15px] leading-relaxed">
            빈 데이터로 시작했어요. 이 기기에서는 바로 저장할 수 있어요. 학생은 관리자 화면의 학생 탭에서 추가하거나, 설정 → 데이터 가져오기로 엑셀
            변환 파일을 넣을 수 있어요.
          </p>
        ) : (
          <>
            <p className="text-[15px] leading-relaxed">학생 {done.students}명의 파일을 암호화해서 올렸어요. 이 기기에서는 바로 저장할 수 있어요.</p>
            <p className="rounded-xl bg-warn/10 px-3 py-2.5 text-sm leading-relaxed">
              변환기 결과 폴더(out/)와 채운 엑셀에는 연락처·학생 비밀번호 원문이 있어요. 이제 지워 주세요.
            </p>
          </>
        )}
        <Link to="/login" className={`${btn.primary} flex items-center justify-center`}>
          로그인하러 가기
        </Link>
      </div>,
    )

  if (already)
    return shell(
      <div className="mt-8 space-y-4">
        <p className="text-[15px]">이미 설정된 저장소예요. 관리자로 로그인한 뒤 설정 → 데이터 가져오기를 써 주세요.</p>
        <Link to="/login" className={`${btn.secondary} flex items-center justify-center`}>
          로그인 화면으로
        </Link>
      </div>,
    )

  return shell(
    <form onSubmit={submit} className="mt-6" noValidate>
      <p className="mb-5 text-sm leading-relaxed text-sub">
        데이터는 이 기기에서 암호화한 뒤에만 공개 저장소에 올라가요. 관리자 비밀번호를 잊으면 데이터를 열 수 없으니 꼭 따로 적어 두세요.
      </p>
      <Field label="관리자 아이디" htmlFor="su-id" hint="영문으로 정하면 로그인 화면에서 일반 키패드가 나와요. 학생 아이디와 겹치면 안 돼요.">
        <input id="su-id" value={adminId} onChange={(e) => setAdminId(e.target.value)} autoCapitalize="off" autoComplete="username" className={inputCls} />
      </Field>
      <Field label={`관리자 비밀번호 (${MIN_ADMIN_PASSWORD}자 이상)`} htmlFor="su-pw" hint="12자 이상 문장처럼 길게 정하면 더 안전해요.">
        <input id="su-pw" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" className={inputCls} />
      </Field>
      <Field label="비밀번호 확인" htmlFor="su-pw2">
        <input id="su-pw2" type="password" value={password2} onChange={(e) => setPassword2(e.target.value)} autoComplete="new-password" className={inputCls} />
      </Field>
      <Field
        label="GitHub 토큰"
        htmlFor="su-token"
        hint={
          <>
            GitHub → Settings → Developer settings → Fine-grained tokens. 저장소는 데이터 저장소 하나만, 권한은 <strong>Contents: Read and write</strong> 만,
            만료일을 정해 주세요. 토큰은 이 기기에만 암호화해서 보관해요.
          </>
        }
      >
        <input id="su-token" type="password" value={githubToken} onChange={(e) => setGithubToken(e.target.value)} autoComplete="off" className={inputCls} />
        {githubToken.trim() !== '' && githubTokenProblem(githubToken) && (
          <p role="alert" className="mt-1.5 text-xs text-warn">
            {githubTokenProblem(githubToken)}
          </p>
        )}
      </Field>
      <Field
        label="시작할 데이터"
        hint={
          importing
            ? '엑셀을 tools/xlsx_to_json.py 로 변환한 파일 7개를 선택해 주세요.'
            : '학생·일정·기록·레슨곡 없이 기본 설정으로 시작해요. 엑셀 변환 파일은 나중에 설정 → 데이터 가져오기로 넣을 수 있어요.'
        }
      >
        <Segmented
          label="시작할 데이터"
          value={source}
          onChange={setSource}
          options={[
            { value: 'empty', label: '빈 데이터로 시작' },
            { value: 'import', label: '엑셀 변환 파일 가져오기' },
          ]}
        />
      </Field>
      {importing && (
        <div className="mt-4">
          <JsonFilesInput
            onChange={(f, err) => {
              setFiles(f)
              setFileError(err)
            }}
          />
          {fileError && (
            <p role="alert" className="mt-2 text-sm text-warn">
              {fileError}
            </p>
          )}
        </div>
      )}

      {error && (
        <p role="alert" className="mt-4 rounded-btn bg-bg px-4 py-3 text-sm">
          {error}
        </p>
      )}
      <button type="submit" disabled={!!progress} className={`${btn.primary} mt-6`}>
        {progress ?? '암호화해서 올리기'}
      </button>
      <Link to="/login" className="mt-3 flex min-h-11 items-center justify-center text-sm text-sub">
        로그인 화면으로
      </Link>
    </form>,
  )
}
