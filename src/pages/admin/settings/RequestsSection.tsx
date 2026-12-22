import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Card } from '../../../components/Card'
import { btn } from '../../../components/Sheet'
import { useToast } from '../../../components/Toast'
import { Field, inputCls } from '../../../components/form'
import { SectionTitle } from '../../../components/ui'
import { api } from '../../../data'
import { useAdminAction } from '../../../data/adminHooks'
import { requestsApi, requestsEnabled } from '../../../data/requests'
import { OpError } from '../../../domain/errors'
import { newRequestsKey } from '../../../domain/requests'
import { useRequestsKey } from '../../../data/requestsQueries'

/** 설정 → 신청곡 (SPEC 7.5): Apps Script 관리자 키를 admin.enc 안에 암호화 저장 */
export function RequestsSection() {
  const run = useAdminAction()
  const qc = useQueryClient()
  const toast = useToast()
  const k = useRequestsKey()
  const saved = k.data ?? null
  const [input, setInput] = useState('')
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)

  const save = async () => {
    setBusy(true)
    const r = await run((t) => api.setRequestsKey(t, input), '신청곡 관리자 키를 저장했어요')
    setBusy(false)
    if (!r.ok) return
    setInput('')
    setShow(false)
    await qc.invalidateQueries({ queryKey: ['requestsKey'] })
    await qc.invalidateQueries({ queryKey: ['requests'] })
  }

  const generate = () => {
    setInput(newRequestsKey())
    setShow(true)
  }

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(input)
      toast('키를 복사했어요')
    } catch {
      toast('복사하지 못했어요. 직접 선택해서 복사해 주세요.', 'error')
    }
  }

  const check = async () => {
    setBusy(true)
    try {
      const list = await requestsApi.list(saved!)
      toast(`연결됐어요 · 신청곡 ${list.length}곡`)
    } catch (e) {
      toast(e instanceof OpError ? e.message : '연결하지 못했어요.', 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <SectionTitle>신청곡</SectionTitle>
      <Card>
        {!requestsEnabled && (
          <p className="mb-3 rounded-xl bg-bg px-3 py-2 text-sm text-sub">
            신청곡 주소(VITE_REQUESTS_URL)가 아직 없어서 신청곡 탭은 "준비 중"으로 보여요. 키는 미리 넣어 둘 수 있어요.
          </p>
        )}
        <p className="text-sm">
          관리자 키:{' '}
          <span className="font-semibold" aria-label="신청곡 관리자 키 상태">
            {k.isPending ? '확인 중…' : saved ? `등록됨 (…${saved.slice(-4)})` : '아직 없어요'}
          </span>
        </p>
        <p className="mt-1 text-xs leading-relaxed text-sub">
          구글 시트 Apps Script 의 스크립트 속성 ADMIN_KEY 와 같은 키를 넣어요. 자료실 PDF 올리기·지우기에도 같은 키를 써요. 키는 관리자 데이터(admin.enc) 안에 암호화해서 보관하고, 학생 파일·백업에는 들어가지 않아요.
        </p>
        <div className="mt-3">
          <Field label="신청곡 관리자 키" htmlFor="rq-key" hint="16자 이상. 처음이면 '새 키 만들기'로 32자 키를 만든 뒤 시트의 ADMIN_KEY 에도 똑같이 넣어 주세요.">
            <input
              id="rq-key"
              type={show ? 'text' : 'password'}
              autoComplete="off"
              spellCheck={false}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              className={`${inputCls} font-mono`}
            />
          </Field>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" className={btn.small} onClick={generate}>
            새 키 만들기
          </button>
          {input && (
            <>
              <button type="button" className={btn.small} onClick={() => setShow((v) => !v)}>
                {show ? '가리기' : '보기'}
              </button>
              <button type="button" className={btn.small} onClick={copy}>
                복사
              </button>
            </>
          )}
        </div>
        <button type="button" className={`${btn.primary} mt-4`} disabled={busy || !input.trim()} onClick={save}>
          키 저장
        </button>
        {saved && requestsEnabled && (
          <button type="button" className={`${btn.secondary} mt-2`} disabled={busy} onClick={check}>
            연결 확인
          </button>
        )}
      </Card>
    </>
  )
}
