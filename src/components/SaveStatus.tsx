import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useSyncExternalStore } from 'react'
import { api } from '../data'
import type { SaveState, SaveSync } from '../data/adapter'
import { useToast } from './Toast'

// 목업처럼 백그라운드 저장이 없는 어댑터용
const IDLE: SaveState = { phase: 'idle', unsaved: false, version: 0 }
const none: SaveSync = { subscribe: () => () => {}, get: () => IDLE, retry: () => {} }

/**
 * 상단 저장 상태 (GitHub 전용 모드): 저장 중… / 저장됨 / 저장 실패(다시 시도)
 * - 아직 올리지 못한 수정이 있으면 창을 닫을 때 경고 (내용은 기기에 암호화해 두었다가 다음에 열면 이어서 저장)
 * - 다른 기기 저장을 받아 데이터가 바뀌면 화면 다시 그리기
 */
export function SaveStatus({ visible = true }: { visible?: boolean }) {
  const sync = api.sync ?? none
  const s = useSyncExternalStore(sync.subscribe, sync.get)
  const qc = useQueryClient()
  const toast = useToast()

  useEffect(() => {
    if (!s.unsaved) return
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [s.unsaved])

  const version = useRef(s.version)
  useEffect(() => {
    if (version.current === s.version) return
    version.current = s.version
    void qc.invalidateQueries({ queryKey: ['admin'] })
    void qc.invalidateQueries({ queryKey: ['settings'] })
  }, [s.version, qc])

  const notice = useRef(s.notice?.id)
  useEffect(() => {
    if (!s.notice || notice.current === s.notice.id) return
    notice.current = s.notice.id
    toast(s.notice.text, 'error')
  }, [s.notice, toast])

  const failed = useRef(false)
  useEffect(() => {
    if (s.phase === 'error' && !failed.current && s.message) toast(s.message, 'error')
    failed.current = s.phase === 'error'
  }, [s.phase, s.message, toast])

  if (!visible || s.phase === 'idle') return null
  return (
    <div role="status" aria-label="저장 상태" className="flex min-w-0 items-center gap-1.5 text-xs font-medium">
      {s.phase === 'saving' && (
        <>
          <span aria-hidden className="size-3 shrink-0 animate-spin rounded-full border-2 border-sub/30 border-t-sub" />
          <span className="text-sub">저장 중…</span>
        </>
      )}
      {s.phase === 'saved' && (
        <>
          <span aria-hidden className="text-done">✓</span>
          <span className="text-sub">저장됨</span>
        </>
      )}
      {s.phase === 'error' && (
        <button
          type="button"
          onClick={() => sync.retry()}
          title={s.message}
          className="flex min-h-11 items-center gap-1 rounded-lg px-1 text-warn"
        >
          <span aria-hidden className="flex size-4 items-center justify-center rounded-full bg-warn text-[11px] font-bold text-white">!</span>
          저장 실패 · <span className="underline underline-offset-2">다시 시도</span>
        </button>
      )}
    </div>
  )
}
