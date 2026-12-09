import { useAuth } from '../../auth/AuthContext'
import { Card, ComingSoon } from '../../components/Card'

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
