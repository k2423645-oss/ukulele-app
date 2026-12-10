import { AppShell } from '../../components/AppShell'
import { CalendarIcon, GearIcon, HomeIcon, MusicIcon, UsersIcon } from '../../components/icons'
import { useSettings } from '../../data/hooks'

export default function AdminLayout() {
  const { data: settings } = useSettings()
  return (
    <AppShell
      appName={settings?.appName ?? ''}
      homeTo="/admin"
      wide
      tabs={[
        { to: '/admin', label: '홈', icon: <HomeIcon />, end: true },
        { to: '/admin/schedule', label: '일정', icon: <CalendarIcon /> },
        { to: '/admin/students', label: '학생', icon: <UsersIcon /> },
        { to: '/admin/songs', label: settings?.labels.songs ?? '레슨곡', icon: <MusicIcon /> },
        { to: '/admin/settings', label: '설정', icon: <GearIcon /> },
      ]}
    />
  )
}
