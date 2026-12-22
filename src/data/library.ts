// 자료실 PDF (SPEC 7.6) — 신청곡과 같은 Apps Script 웹 앱으로 관리자 구글 드라이브 자료실 폴더(스크립트 속성 LIBRARY_FOLDER_ID)에 저장.
// GitHub(공개 데이터 저장소)에는 올리지 않는다. 자료 목록(제목·링크·파일 id)만 admin.enc 와 학생 파일에.
//
// 진행 표시: 브라우저의 업로드 바이트 진행률(xhr.upload.onprogress)을 쓰면 CORS 사전 요청(OPTIONS)이 생기는데
// Apps Script 는 사전 요청을 받지 못한다. 그래서 "파일 읽기(%) → 올리는 중 → 드라이브에 저장 중" 단계로 보여 준다.
import { fileProblem } from '../domain/materials'
import { OpError } from '../domain/errors'
import type { MaterialFile } from '../domain/types'
import { call, requestsEnabled } from './requests'

const WHAT = '자료실 파일'

/** 파일 올리기는 신청곡 주소(VITE_REQUESTS_URL)가 있을 때만 */
export const libraryUploadEnabled = requestsEnabled

export type UploadStage = { stage: 'reading'; percent: number } | { stage: 'uploading' } | { stage: 'done' }

/** File → base64 (data: 앞부분 뺌), 읽는 동안 % */
export function readBase64(file: Blob, onPercent: (p: number) => void): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onprogress = (e) => e.lengthComputable && onPercent(Math.round((e.loaded / e.total) * 100))
    r.onerror = () => reject(new OpError('READ', '파일을 읽지 못했어요. 다시 선택해 주세요.'))
    r.onload = () => {
      const s = String(r.result ?? '')
      resolve(s.slice(s.indexOf(',') + 1))
    }
    r.readAsDataURL(file)
  })
}

export const libraryApi = {
  /** PDF 1개 → 드라이브 (관리자 키 필요). 10MB·PDF 검사는 올리기 전에 여기서 먼저 */
  async upload(adminKey: string, file: File, onStage: (s: UploadStage) => void = () => {}): Promise<MaterialFile> {
    const problem = fileProblem(file)
    if (problem) throw new OpError('BAD_FILE', problem)
    onStage({ stage: 'reading', percent: 0 })
    const data = await readBase64(file, (percent) => onStage({ stage: 'reading', percent }))
    onStage({ stage: 'uploading' })
    const name = /\.pdf$/i.test(file.name) ? file.name : `${file.name}.pdf`
    const r = await call<MaterialFile>({ action: 'upload', adminKey, name, data }, WHAT)
    onStage({ stage: 'done' })
    return r
  },
  /** 드라이브 파일 → 휴지통 (자료실 폴더 안 파일만). 이미 없으면 그냥 넘어감 */
  async remove(adminKey: string, fileId: string): Promise<void> {
    try {
      await call<{ id: string }>({ action: 'deleteFile', adminKey, id: fileId }, WHAT)
    } catch (e) {
      if (e instanceof OpError && e.code === 'NOT_FOUND') return
      throw e
    }
  },
}
