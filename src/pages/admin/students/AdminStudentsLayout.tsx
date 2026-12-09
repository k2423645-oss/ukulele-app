import { Outlet, useMatch, useSearchParams } from 'react-router-dom'
import { Card } from '../../../components/Card'
import AdminStudents from './AdminStudents'

/**
 * 학생 탭 레이아웃 (SPEC 5.0: PC ≥1024px 관리자 화면 2단 = 목록 | 상세).
 * - 휴대폰: /admin/students 는 목록만, /admin/students/:id 는 상세만
 * - PC: 왼쪽 목록(따로 스크롤) + 오른쪽 상세. 단체반 보기는 한 단으로 넓게
 */
export default function AdminStudentsLayout() {
  const detail = useMatch('/admin/students/:id')
  const [params] = useSearchParams()
  if (!detail && params.get('view') === 'groups') return <AdminStudents />

  return (
    <div className="lg:grid lg:grid-cols-[400px_minmax(0,1fr)] lg:items-start lg:gap-6">
      <div className={`${detail ? 'hidden lg:block' : ''} lg:sticky lg:top-16 lg:max-h-[calc(100dvh-8.5rem)] lg:overflow-y-auto lg:pb-4`}>
        <AdminStudents />
      </div>
      <div className={detail ? '' : 'hidden lg:block'}>
        <Outlet />
      </div>
    </div>
  )
}

/** PC 오른쪽 칸: 아직 고른 학생이 없을 때 */
export function StudentDetailEmpty() {
  return (
    <Card className="py-16 text-center">
      <div aria-hidden className="mx-auto mb-3 size-12 rounded-full bg-peach/40" />
      <p className="text-sm text-sub">왼쪽 목록에서 학생을 고르면 자세한 정보가 여기에 보여요.</p>
    </Card>
  )
}
