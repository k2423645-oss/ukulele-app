import { AppShell } from '../../components/AppShell'
import { CalendarIcon, HomeIcon, MusicIcon, NoteIcon } from '../../components/icons'
import { useSettings } from '../../data/hooks'

export default function StudentLayout() {
  const { data: settings } = useSettings()
  return (
    <AppShell
      appName={settings?.appName ?? ''}
      homeTo="/student"
      tabs={[
        { to: '/student', label: '홈', icon: <HomeIcon />, end: true },
        { to: '/student/schedule', label: '일정', icon: <CalendarIcon /> },
        { to: '/student/requests', label: '신청곡', icon: <MusicIcon /> },
        { to: '/student/records', label: '내 기록', icon: <NoteIcon /> },
      ]}
    />
  )
}
