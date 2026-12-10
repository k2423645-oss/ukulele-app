import { useMemo } from 'react'
import { computeCounts, numberLogs, usageRate } from '../../domain/counts'
import { addMinutes, nowSeoul } from '../../domain/date'
import { partitionSongs } from '../../domain/songs'
import type { LessonLog, StudentBootstrap } from '../../domain/types'

/** 학생 화면 공용 파생 값 (계산은 모두 src/domain 순수 함수) */
export function useStudentDerived(b: StudentBootstrap | undefined) {
  return useMemo(() => {
    if (!b) return null
    const now = nowSeoul()
    const counts = computeCounts(b.student, b.logs, b.credits, b.settings.deductRules)
    const sessionsSorted = [...b.sessions].sort((x, y) => (x.date + x.start).localeCompare(y.date + y.start))
    // 다가오는 수업: 예정 상태이고 끝나는 시각이 지금 이후
    const upcoming = sessionsSorted.filter(
      (s) =>
        s.state === 'scheduled' &&
        (s.date > now.date || (s.date === now.date && addMinutes(s.start, s.durationMin) > now.time)),
    )
    const logBySession = new Map<string, LessonLog>()
    for (const l of b.logs) if (l.sessionId) logBySession.set(l.sessionId, l)
    const numbered = numberLogs(b.student, b.logs)
    // 홈 "최근 코멘트" 카드: 수업 내용 또는 코멘트가 있는 가장 최근 회차
    const latestComment = numbered.find((n) => n.log.comment.trim() || n.log.progress.trim())
    return {
      today: now.date,
      counts,
      usage: usageRate(counts),
      sessionsSorted,
      upcoming,
      logBySession,
      numbered,
      latestComment,
      songs: partitionSongs(b.songs, now.date),
    }
  }, [b])
}
