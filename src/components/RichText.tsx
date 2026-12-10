import { Fragment, useLayoutEffect, useRef, useState, type ReactNode } from 'react'

// 링크로 바꿀 주소: http(s):// 로 시작하는 부분. 끝에 붙은 문장부호·괄호는 링크에서 뺀다.
const URL_RE = /(https?:\/\/[^\s<>"']+)/g
const TRAILING = /[).,!?;:'"\]}>~]+$/

/** 한 덩어리 텍스트에서 주소만 <a> 로 바꾼다 (나머지는 글자 그대로) */
export function linkify(text: string) {
  const out: ReactNode[] = []
  let last = 0
  for (const m of text.matchAll(URL_RE)) {
    const raw = m[0]
    const url = raw.replace(TRAILING, '')
    const at = m.index ?? 0
    if (at > last) out.push(text.slice(last, at))
    out.push(
      <a key={at} href={url} target="_blank" rel="noopener noreferrer" className="break-all font-medium text-brown underline underline-offset-2">
        {url}
      </a>,
    )
    last = at + url.length
  }
  if (last < text.length) out.push(text.slice(last))
  return out.map((n, i) => <Fragment key={i}>{n}</Fragment>)
}

/**
 * 줄바꿈·이모지·번호 목록을 입력한 그대로 보여 주는 글 (카톡 복사 그대로 유지), 링크는 누를 수 있게.
 * clampLines 가 있으면 그 줄 수까지만 보이고, 넘칠 때만 "더보기" 버튼을 붙인다.
 */
export function RichText({ text, className = '', clampLines }: { text: string; className?: string; clampLines?: number }) {
  const ref = useRef<HTMLParagraphElement>(null)
  const [expanded, setExpanded] = useState(false)
  const [overflow, setOverflow] = useState(false)
  const clamped = !!clampLines && !expanded

  useLayoutEffect(() => {
    const el = ref.current
    if (!el || !clampLines || expanded) return
    setOverflow(el.scrollHeight > el.clientHeight + 1)
  }, [text, clampLines, expanded])

  return (
    <>
      <p
        ref={ref}
        className={`whitespace-pre-wrap break-words ${className}`}
        style={clamped ? { display: '-webkit-box', WebkitBoxOrient: 'vertical', WebkitLineClamp: clampLines, overflow: 'hidden' } : undefined}
      >
        {linkify(text)}
      </p>
      {clampLines && (overflow || expanded) && (
        <button type="button" aria-expanded={expanded} onClick={() => setExpanded((v) => !v)} className="min-h-10 text-sm font-medium text-brown">
          {expanded ? '접기' : '더보기'}
        </button>
      )}
    </>
  )
}
