import { Link } from 'react-router-dom'
import { logBadge } from '../../../components/SessionCard'
import { Badge } from '../../../components/ui'
import { formatDotDate, formatKoreanDate } from '../../../domain/date'
import type { MonthKind, MonthReport } from '../../../domain/stats'
import type { Student } from '../../../domain/types'

export const MONTH_KIND: Record<MonthKind, { label: string; unit: string; empty: string }> = {
  newStudents: { label: '신규 등록', unit: '명', empty: '신규 등록이 없어요' },
  lessonMembers: { label: '레슨 회원', unit: '명', empty: '일정이 있는 학생이 없어요' },
  completed: { label: '레슨 완료', unit: '건', empty: '완료한 수업이 없어요' },
  cancelled: { label: '취소', unit: '건', empty: '취소·결석이 없어요' },
}

/** 동명이인 구분: 아이디가 이름과 다르면 함께 */
const nameOf = (s: Student) => (s.loginId !== s.name ? `${s.name}(${s.loginId})` : s.name)

function StudentLink({ s }: { s: Student }) {
  return (
    <Link to={`/admin/students/${s.id}`} className="font-semibold text-text underline decoration-black/20 underline-offset-4">
      {nameOf(s)}
    </Link>
  )
}

const row = 'flex flex-wrap items-center gap-x-2 gap-y-1 py-3'

/** 월간 현황 카드의 상세 목록 (휴대폰: 시트 / PC: 오른쪽 칸) */
export function MonthDetail({ kind, report, monthWord }: { kind: MonthKind; report: MonthReport; monthWord: string }) {
  const empty = <p className="py-8 text-center text-sm text-sub">{`${monthWord} ${MONTH_KIND[kind].empty}`}</p>

  if (kind === 'newStudents') {
    if (!report.newStudents.length) return empty
    return (
      <ul className="divide-y divide-black/5" aria-label="신규 등록 목록">
        {report.newStudents.map(({ student, remaining }) => (
          <li key={student.id} className={row}>
            <StudentLink s={student} />
            <span className="text-sm text-sub">등록일 {formatDotDate(student.registeredAt)}</span>
            <span className={`ml-auto text-sm ${remaining < 0 ? 'font-semibold text-primary' : ''}`}>잔여 {remaining}회</span>
          </li>
        ))}
      </ul>
    )
  }

  if (kind === 'lessonMembers') {
    if (!report.lessonMembers.length) return empty
    return (
      <>
        <p className="pb-1 text-xs text-sub">잔여 회차가 적은 순이에요. 예정은 이번 달 일정 수(취소 제외)예요.</p>
        <ul className="divide-y divide-black/5" aria-label="레슨 회원 목록">
          {report.lessonMembers.map(({ student, done, planned, remaining, low }) => (
            <li key={student.id} className={row}>
              <StudentLink s={student} />
              {low && <Badge tone="warn">회차 충전 필요</Badge>}
              <span className="text-sm text-sub">
                완료 {done} / 예정 {planned}
              </span>
              <span className={`ml-auto text-sm ${remaining < 0 ? 'font-semibold text-primary' : ''}`}>잔여 {remaining}회</span>
            </li>
          ))}
        </ul>
      </>
    )
  }

  if (kind === 'completed') {
    if (!report.completed.length) return empty
    return (
      <>
        <ul className="flex flex-wrap gap-2 pb-2" aria-label="학생별 완료 횟수">
          {report.completedByStudent.map(({ student, count }) => (
            <li key={student.id} className="rounded-full bg-bg px-3 py-1.5 text-sm">
              <StudentLink s={student} /> <strong>{count}회</strong>
            </li>
          ))}
        </ul>
        <ul className="divide-y divide-black/5" aria-label="레슨 완료 목록">
          {report.completed.map(({ log, student }) => (
            <li key={log.id} className="py-3">
              <div className="flex flex-wrap items-center gap-x-2">
                <span className="text-sm text-sub">{formatKoreanDate(log.date)}</span>
                <StudentLink s={student} />
                {log.status === 'makeup_done' && logBadge(log.status)}
              </div>
              {log.progress && <p className="mt-1 truncate text-[15px]">{log.progress.split('\n')[0]}</p>}
              {log.comment && <p className="mt-0.5 truncate text-sm text-sub">{log.comment.split('\n')[0]}</p>}
            </li>
          ))}
        </ul>
      </>
    )
  }

  if (!report.cancelled.length) return empty
  return (
    <ul className="divide-y divide-black/5" aria-label="취소 목록">
      {report.cancelled.map(({ log, student, deducted, makeup }) => (
        <li key={log.id} className={row}>
          <span className="text-sm text-sub">{formatKoreanDate(log.date)}</span>
          <StudentLink s={student} />
          {logBadge(log.status)}
          <span className="ml-auto flex gap-1">
            <Badge tone={deducted ? 'neutral' : 'done'}>{deducted ? '차감' : '차감 안 함'}</Badge>
            <Badge tone={makeup ? 'scheduled' : 'neutral'}>{makeup ? `보강 ${formatKoreanDate(makeup.date)}` : '보강 없음'}</Badge>
          </span>
        </li>
      ))}
    </ul>
  )
}
