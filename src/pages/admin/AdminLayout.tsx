import { AppShell } from '../../components/AppShell'
import { CalendarIcon, FolderIcon, HomeIcon, MusicIcon, UsersIcon } from '../../components/icons'
import { useSettings } from '../../data/hooks'
import { usePrefetchAdminRequests } from '../../data/requestsQueries'

export default function AdminLayout() {
  const { data: settings } = useSettings()
  usePrefetchAdminRequests() // 신청곡 탭을 열기 전에 미리
  return (
    <AppShell
      appName={settings?.appName ?? ''}
      homeTo="/admin"
      wide
      settingsTo="/admin/settings"
      tabs={[
        { to: '/admin', label: '홈', icon: <HomeIcon />, end: true },
        { to: '/admin/schedule', label: '일정', icon: <CalendarIcon /> },
        { to: '/admin/students', label: '학생', icon: <UsersIcon /> },
        { to: '/admin/requests', label: '신청곡', icon: <MusicIcon /> },
        { to: '/admin/library', label: '자료실', icon: <FolderIcon /> },
      ]}
    />
  )
}
