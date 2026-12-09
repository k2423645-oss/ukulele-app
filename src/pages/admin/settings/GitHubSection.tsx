import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Card } from '../../../components/Card'
import { Field, inputCls } from '../../../components/form'
import { JsonFilesInput } from '../../../components/JsonFilesInput'
import { btn, ConfirmSheet, Sheet } from '../../../components/Sheet'
import { Badge, SectionTitle } from '../../../components/ui'
import { api } from '../../../data'
import type { ImportFiles } from '../../../data/adapter'
import { useAdminAction, useCanWrite } from '../../../data/adminHooks'
import { measureKdf } from '../../../domain/crypto'
import { githubTokenProblem } from '../../../domain/githubToken'

/** 설정 → GitHub 전용 모드 (SPEC 3.6·7.4): 이 기기 토큰 · 데이터 가져오기 · 속도 재기 */
export function GitHubSection() {
  const run = useAdminAction()
  const qc = useQueryClient()
  const canWrite = useCanWrite()
  const [tokenOpen, setTokenOpen] = useState(false)
  const [tokenInput, setTokenInput] = useState('')
  const [importFiles, setImportFiles] = useState<ImportFiles | null>(null)
  const [importError, setImportError] = useState<string | null>(null)
  const [confirmImport, setConfirmImport] = useState(false)
  const [progress, setProgress] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [speed, setSpeed] = useState<string | null>(null)
  const gh = api.github!

  const refreshCanWrite = () => qc.invalidateQueries({ queryKey: ['canWrite'] })

  const saveToken = async () => {
    setBusy(true)
    const r = await run((t) => gh.registerDeviceToken(t, tokenInput), '이 기기에서 저장할 수 있어요')
    setBusy(false)
    if (r.ok) {
      setTokenOpen(false)
      setTokenInput('')
      refreshCanWrite()
    }
  }

  const doImport = async () => {
    setBusy(true)
    const r = await run(
      (t) => gh.importData(t, importFiles!, (d, n) => setProgress(`학생 파일 열쇠 만드는 중… ${d}/${n}`)),
      '데이터를 가져왔어요',
    )
    setBusy(false)
    setProgress(null)
    if (r.ok) setConfirmImport(false)
  }

  const measure = async () => {
    setSpeed('재는 중…')
    const iterations = await gh.kdfIterations()
    const ms = await measureKdf(iterations)
    const judge = ms <= 1000 ? '괜찮아요' : ms <= 2000 ? '조금 느려요' : '느려요 — 반복 횟수를 낮추는 것을 검토해 주세요'
    setSpeed(`이 기기에서 로그인 계산에 약 ${(ms / 1000).toFixed(2)}초 걸려요 (${iterations.toLocaleString()}회) · ${judge}`)
  }

  return (
    <>
      <SectionTitle>이 기기에서 저장하기</SectionTitle>
      <Card className="space-y-3">
        <div className="flex items-center gap-2">
          {canWrite.data ? <Badge tone="done">저장할 수 있어요</Badge> : <Badge tone="warn">읽기 전용</Badge>}
        </div>
        <p className="text-sm leading-relaxed text-sub">
          저장하려면 기기마다 한 번 GitHub 토큰을 등록해요. 토큰은 관리자 비밀번호로 암호화해서 이 기기에만 보관해요.
        </p>
        <button type="button" className={btn.secondary} onClick={() => setTokenOpen(true)}>
          {canWrite.data ? '토큰 바꾸기' : '토큰 등록하기'}
        </button>
        {canWrite.data && (
          <button
            type="button"
            className={btn.secondary}
            onClick={() => {
              gh.forgetDeviceToken()
              refreshCanWrite()
            }}
          >
            이 기기에서 토큰 지우기
          </button>
        )}
      </Card>

      <SectionTitle>데이터 가져오기</SectionTitle>
      <Card className="space-y-3">
        <p className="text-sm leading-relaxed text-sub">변환기 결과로 전체 데이터를 바꿔 넣어요. 지금 데이터는 모두 바뀌어요(이전 내용은 저장소 이력에 암호문으로 남아요).</p>
        <JsonFilesInput
          onChange={(f, err) => {
            setImportFiles(f)
            setImportError(err)
          }}
        />
        {importError && (
          <p role="alert" className="text-sm text-warn">
            {importError}
          </p>
        )}
        <button type="button" className={btn.secondary} disabled={!importFiles} onClick={() => setConfirmImport(true)}>
          가져오기
        </button>
      </Card>

      <SectionTitle>이 기기 속도 재기</SectionTitle>
      <Card className="space-y-2">
        <p className="text-sm text-sub">학생 휴대폰에서 열어 눌러 보면 로그인이 얼마나 걸릴지 알 수 있어요. 1초 안쪽이면 괜찮아요.</p>
        <button type="button" className={btn.secondary} onClick={measure}>
          속도 재기
        </button>
        {speed && (
          <p role="status" className="text-sm">
            {speed}
          </p>
        )}
      </Card>

      <Sheet
        open={tokenOpen}
        onClose={() => setTokenOpen(false)}
        title="GitHub 토큰 등록"
        footer={
          <button type="button" className={btn.primary} disabled={busy || !!githubTokenProblem(tokenInput)} onClick={saveToken}>
            {busy ? '확인하는 중…' : '등록'}
          </button>
        }
      >
        <Field
          label="GitHub 토큰"
          htmlFor="gh-token"
          hint={
            <>
              Fine-grained 토큰: 저장소는 데이터 저장소 하나만, 권한은 <strong>Contents: Read and write</strong> 만, 만료일을 정해 주세요.
            </>
          }
        >
          <input id="gh-token" type="password" autoComplete="off" value={tokenInput} onChange={(e) => setTokenInput(e.target.value)} className={inputCls} />
          {tokenInput.trim() !== '' && githubTokenProblem(tokenInput) && (
            <p role="alert" className="mt-1.5 text-xs text-warn">
              {githubTokenProblem(tokenInput)}
            </p>
          )}
        </Field>
      </Sheet>
      <ConfirmSheet
        open={confirmImport}
        onClose={() => setConfirmImport(false)}
        title="데이터를 바꿔 넣을까요?"
        message={progress ?? '지금 데이터가 모두 선택한 파일 내용으로 바뀌고, 학생 파일도 새로 만들어요. 학생 비밀번호는 파일에 있는 값으로 바뀌어요.'}
        confirmLabel="가져오기"
        onConfirm={doImport}
        busy={busy}
      />
    </>
  )
}
