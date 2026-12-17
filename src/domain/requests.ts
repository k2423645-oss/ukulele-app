// 신청곡 (SPEC 7.5) — 구글 시트 + Apps Script 에 저장. 암호화 데이터(admin.enc)와 완전히 별개.
// 검사 규칙은 tools/apps-script/Code.gs 와 같게 둔다 (앱에서 먼저 막고, 서버에서 다시 막음).
import { OpError } from './errors'

export const REQUEST_STATUSES = ['신청됨', '수업 예정', '연습 중', '완료', '보류'] as const
export type RequestStatus = (typeof REQUEST_STATUSES)[number]

export const REQUEST_LIMITS = { student: 30, title: 50, artist: 50, link: 300, comment: 200 } as const
export const REQUESTS_PER_DAY = 10

export interface SongRequest {
  id: string
  /** "yyyy-MM-dd HH:mm" (서울) */
  date: string
  student: string
  title: string
  artist: string
  link: string
  status: RequestStatus
  comment: string
}

export interface RequestInput {
  title: string
  artist: string
  link: string
}

/** 상태 배지 색 (SPEC 8 상태 색과 맞춤) */
export const REQUEST_TONE: Record<RequestStatus, 'neutral' | 'scheduled' | 'warn' | 'done' | 'cancelled'> = {
  신청됨: 'neutral',
  '수업 예정': 'scheduled',
  '연습 중': 'warn',
  완료: 'done',
  보류: 'cancelled',
}

const LINK_RE = /^https:\/\/[^\s/?#]+\.[^\s]+$/i

/** 신청 입력 검사 → 문제가 있으면 안내 문구, 없으면 null */
export function requestInputProblem(input: RequestInput): string | null {
  const title = input.title.trim()
  const artist = input.artist.trim()
  const link = input.link.trim()
  if (!title) return '곡을 입력해 주세요.'
  if (title.length > REQUEST_LIMITS.title) return `곡은 ${REQUEST_LIMITS.title}자까지 쓸 수 있어요.`
  if (artist.length > REQUEST_LIMITS.artist) return `아티스트는 ${REQUEST_LIMITS.artist}자까지 쓸 수 있어요.`
  if (link.length > REQUEST_LIMITS.link) return `참고링크는 ${REQUEST_LIMITS.link}자까지 쓸 수 있어요.`
  if (link && !LINK_RE.test(link)) return '참고링크는 https:// 로 시작하는 주소만 쓸 수 있어요.'
  return null
}

/** 신청곡 관리자 키: 32자 임의 문자열 (영문 대소문자·숫자) */
export function newRequestsKey(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789'
  // 256 % 56 = 32 이라 앞쪽 글자가 조금 더 자주 나오지 않게, 그 범위를 넘는 값은 버린다
  const limit = 256 - (256 % chars.length)
  let out = ''
  while (out.length < 32) {
    for (const b of crypto.getRandomValues(new Uint8Array(48))) {
      if (b < limit && out.length < 32) out += chars[b % chars.length]
    }
  }
  return out
}

export const MIN_REQUESTS_KEY = 16

/** 저장할 관리자 키 정리 + 검사 (빈 값 = 지우기 → null) */
export function cleanRequestsKey(key: string | null): string | null {
  const k = (key ?? '').trim()
  if (!k) return null
  if (/\s/.test(k)) throw new OpError('INVALID_KEY', '관리자 키에 띄어쓰기를 넣을 수 없어요.')
  if (k.length < MIN_REQUESTS_KEY) throw new OpError('SHORT_KEY', `관리자 키는 ${MIN_REQUESTS_KEY}자 이상이어야 해요. "새 키 만들기"로 32자 키를 만들 수 있어요.`)
  return k
}
