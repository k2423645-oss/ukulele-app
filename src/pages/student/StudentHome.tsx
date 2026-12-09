import { useProfile } from '../../auth/AuthContext'
import { ComingSoon } from '../../components/Card'
import { formatKoreanDate, todaySeoul } from '../../domain/date'

export default function StudentHome() {
  const profile = useProfile()
  return (
    <div className="space-y-4">
      <div className="pt-2">
        <p className="text-sm text-sub">{formatKoreanDate(todaySeoul())}</p>
        <h1 className="mt-1 text-2xl font-bold">{profile.name}님, 안녕하세요</h1>
        {profile.role === 'student' && profile.student.status === 'paused' && (
          <p className="mt-2 inline-block rounded-full bg-bg px-3 py-1 text-xs font-medium text-sub ring-1 ring-black/5">휴강 중이에요</p>
        )}
      </div>
      <ComingSoon title="학생 홈" items={['수업 횟수 · 잔여 회차 요약', '다음 수업', '이번 주 레슨곡', '최근 코멘트']} />
    </div>
  )
}
