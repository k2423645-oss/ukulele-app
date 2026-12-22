// 신청곡 API (SPEC 7.5) — 구글 Apps Script 웹 앱. GitHub 저장(백그라운드 큐)과 완전히 별개로 즉시 처리.
// 주소는 공개돼도 되는 빌드 설정 VITE_REQUESTS_URL. 비어 있으면 신청곡 탭은 "준비 중".
// 요청은 모두 POST + Content-Type: text/plain (브라우저가 CORS 사전 요청을 보내지 않음 → Apps Script 와 호환)
import { OpError } from '../domain/errors'
import { connectionMessage } from '../domain/githubToken'
import type { RequestInput, RequestStatus, SongRequest } from '../domain/requests'

const URL_ = ((import.meta.env.VITE_REQUESTS_URL as string | undefined) ?? '').trim()

export const requestsEnabled = URL_ !== ''

type Reply<T> = { ok: true; data: T } | { ok: false; code?: string; error?: string }

/** 관리자 키가 틀렸거나 시트에 키가 없을 때 */
export class RequestsKeyError extends OpError {}

/** Apps Script 웹 앱 호출 (신청곡·자료실 파일 공용) */
export async function call<T>(body: Record<string, unknown>, what = '신청곡'): Promise<T> {
  if (!requestsEnabled) throw new OpError('NOT_READY', `${what}은 준비 중이에요.`)
  let res: Response
  try {
    res = await fetch(URL_, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(body),
      redirect: 'follow', // Apps Script 는 응답을 googleusercontent 주소로 넘겨준다
      cache: 'no-store',
    })
  } catch {
    throw new OpError('NETWORK', connectionMessage(navigator.onLine))
  }
  let reply: Reply<T>
  try {
    reply = (await res.json()) as Reply<T>
  } catch {
    throw new OpError('REQUESTS', `${what} 서버가 응답하지 않아요. 잠시 후 다시 시도해 주세요.`)
  }
  if (reply.ok) return reply.data
  const message = reply.error || `${what}을 처리하지 못했어요. 잠시 후 다시 시도해 주세요.`
  if (reply.code === 'FORBIDDEN' || reply.code === 'NOT_CONFIGURED') throw new RequestsKeyError(reply.code, message)
  throw new OpError(reply.code ?? 'REQUESTS', message)
}

export const requestsApi = {
  /** 학생: 신청 추가 (추가만 가능) */
  add: (student: string, input: RequestInput) =>
    call<SongRequest>({ action: 'add', student, title: input.title.trim(), artist: input.artist.trim(), link: input.link.trim() }),
  /** 학생: 내 신청 목록 (이름 기준) */
  mine: (student: string) => call<SongRequest[]>({ action: 'mine', student }),
  /** 관리자: 전체 목록 */
  list: (adminKey: string) => call<SongRequest[]>({ action: 'list', adminKey }),
  /** 관리자: 상태·선생님 한마디 수정 */
  update: (adminKey: string, id: string, patch: { status?: RequestStatus; comment?: string }) =>
    call<SongRequest>({ action: 'update', adminKey, id, ...patch }),
  /** 관리자: 삭제 */
  remove: (adminKey: string, id: string) => call<{ id: string }>({ action: 'delete', adminKey, id }),
}
