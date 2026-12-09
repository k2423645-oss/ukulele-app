import { useState } from 'react'
import type { AdminDerived } from '../../../data/adminHooks'
import type { LogStatus, Session } from '../../../domain/types'
import { AttendanceSheet } from './AttendanceSheet'
import { SessionEditSheet } from './SessionEditSheet'
import { SessionFormSheet, type SessionFormInit } from './SessionFormSheet'

type Open =
  | { kind: 'add'; init: SessionFormInit; key: number }
  | { kind: 'edit'; session: Session }
  | { kind: 'attend'; session: Session; preset?: LogStatus }
  | null

/** 홈·일정 화면에서 같이 쓰는 시트 묶음 (추가 · 수정 · 수업 처리 · 보강) */
export function useScheduleSheets(d: AdminDerived | null) {
  const [open, setOpen] = useState<Open>(null)
  const close = () => setOpen(null)
  const api = {
    add: (init: SessionFormInit) => setOpen({ kind: 'add', init, key: Date.now() }),
    edit: (session: Session) => setOpen({ kind: 'edit', session }),
    attend: (session: Session, preset?: LogStatus) => setOpen({ kind: 'attend', session, preset }),
  }
  const element = !d ? null : open?.kind === 'add' ? (
    <SessionFormSheet key={open.key} d={d} init={open.init} onClose={close} />
  ) : open?.kind === 'edit' ? (
    <SessionEditSheet key={open.session.id} d={d} session={open.session} onClose={close} />
  ) : open?.kind === 'attend' ? (
    <AttendanceSheet
      key={open.session.id}
      d={d}
      session={open.session}
      presetStatus={open.preset}
      onClose={close}
      onMakeup={(s, ids) => api.add({ date: d.today, studentIds: ids, makeupOf: s.id })}
    />
  ) : null
  return { ...api, element }
}
