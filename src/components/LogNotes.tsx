import type { ReactNode } from 'react'
import { RichText } from './RichText'

// 수업 기록의 "학생 공개 코멘트"와 "비공개 메모"를 한눈에 구분 (선생님 피드백)
// - 공개 코멘트: 연분홍 상자 + "💬 선생님 코멘트"
// - 비공개 메모: 회색 점선 상자 + "🔒 비공개 · 학생에게 안 보여요" (관리자 화면에만)
// 보기 화면과 입력 칸(수업 처리 시트·기록 수정)에 같은 라벨·색을 쓴다.

export const COMMENT_LABEL = '💬 선생님 코멘트'
export const PRIVATE_LABEL = '🔒 비공개 · 학생에게 안 보여요'

const commentBox = 'rounded-xl bg-primary-soft px-3 py-2'
const privateBox = 'rounded-xl border border-dashed border-sub/60 bg-bg/60 px-3 py-2'
const labelCls = 'mb-0.5 block text-xs font-semibold'
const fieldLabelCls = 'mb-1.5 block text-sm font-semibold'

/** 수업 내용과 코멘트·메모 사이 구분선 (button 안에서도 쓸 수 있게 span) */
export function NotesDivider() {
  return <span aria-hidden className="mt-3 block border-t border-black/10" />
}

/**
 * 학생에게 보이는 코멘트 (보기).
 * rich: 줄바꿈·링크 그대로(div) — 학생 기록 화면. 아니면 button 안에서도 쓸 수 있게 span 으로만.
 */
export function CommentBox({ text, clampLines, rich = false }: { text: string; clampLines?: number; rich?: boolean }) {
  if (rich)
    return (
      <div role="group" aria-label="선생님 코멘트" className={`mt-2 ${commentBox}`}>
        <p className={`${labelCls} text-primary`}>{COMMENT_LABEL}</p>
        <RichText text={text} clampLines={clampLines} className="text-sm leading-relaxed text-text" />
      </div>
    )
  return (
    <span role="group" aria-label="선생님 코멘트" className={`mt-2 block ${commentBox}`}>
      <span className={`${labelCls} text-primary`}>{COMMENT_LABEL}</span>
      <span className={`block whitespace-pre-wrap break-words text-sm leading-relaxed text-text ${clampLines ? 'line-clamp-3' : ''}`}>{text}</span>
    </span>
  )
}

/** 비공개 메모 (보기, 관리자 화면 전용) */
export function PrivateNoteBox({ text }: { text: string }) {
  return (
    <span role="group" aria-label="비공개 메모" className={`mt-2 block ${privateBox}`}>
      <span className={`${labelCls} text-sub`}>{PRIVATE_LABEL}</span>
      <span className="block whitespace-pre-wrap break-words text-sm leading-relaxed text-sub">{text}</span>
    </span>
  )
}

/** 입력 칸용 상자: 같은 라벨·색. children 안의 textarea 는 흰 배경으로 */
export function CommentFieldBox({ htmlFor, hint, children }: { htmlFor?: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <div className={`field mt-4 ${commentBox} pb-3 pt-2.5`} data-testid="comment-field">
      <label htmlFor={htmlFor} className={`${fieldLabelCls} text-primary`}>
        {COMMENT_LABEL}
      </label>
      {hint && <p className="-mt-1 mb-1.5 text-xs text-brown/70">{hint}</p>}
      {children}
    </div>
  )
}

export function PrivateFieldBox({ htmlFor, children }: { htmlFor: string; children: ReactNode }) {
  return (
    <div className={`field mt-4 ${privateBox} pb-3 pt-2.5`} data-testid="private-field">
      <label htmlFor={htmlFor} className={`${fieldLabelCls} text-sub`}>
        {PRIVATE_LABEL}
      </label>
      {children}
    </div>
  )
}

/** 코멘트·비공개 메모 입력칸 기본 줄 수 (예전 2줄의 약 2배 높이, 내용이 길면 AutoTextarea 가 더 늘린다) */
export const NOTE_ROWS = 5

/** 상자 안 입력칸 (회색 바탕 대신 흰 바탕) */
export const noteTextareaCls = 'w-full rounded-lg bg-card px-3 py-2.5 text-[15px] outline-none ring-primary focus:ring-2'
