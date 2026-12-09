import { useAuth } from '../../auth/AuthContext'
import { Card, ComingSoon } from '../../components/Card'
import { formatKoreanDate, todaySeoul } from '../../domain/date'

export function AdminHome() {
  return (
    <div className="space-y-4">
      <div className="pt-2">
        <p className="text-sm text-sub">{formatKoreanDate(todaySeoul())}</p>
        <h1 className="mt-1 text-2xl font-bold">선생님, 안녕하세요</h1>
      </div>
      <ComingSoon title="관리자 홈" items={['이번 달 집계 (신규 등록·회원 수·완료·취소)', '오늘의 레슨 n/m 완료', '처리하지 않은 지난 수업 알림']} />
    </div>
  )
}
export function AdminSchedule() {
  return <ComingSoon title="일정" items={['월 달력 (학생 이름 칩)', '일정 추가·반복·단체', '수정·삭제 범위 선택', '일괄 선택 모드']} />
}
export function AdminStudents() {
  return <ComingSoon title="학생" items={['학생 카드 목록 · 검색 · 필터', '학생 추가·수정·비밀번호 재설정', '회차 충전', '학습 현황 기록']} />
}
export function AdminSongs() {
  return <ComingSoon title="레슨곡" items={['레슨곡 목록', '추가·수정 (악보 링크 여러 개, 공개 대상)']} />
}
export function AdminSettings() {
  const { logout } = useAuth()
  return (
    <div className="space-y-4">
      <ComingSoon title="설정" items={['앱 이름 · 메뉴 라벨', '기본 수업 시간 · 잔여 경고 기준', '상태별 차감 규칙', '백업 내보내기']} />
      <Card>
        <button type="button" onClick={logout} className="h-12 w-full rounded-btn bg-bg font-semibold text-text">
          로그아웃
        </button>
      </Card>
    </div>
  )
}
