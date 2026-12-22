import { AppShell } from '../../components/AppShell'
import { CalendarIcon, FolderIcon, HomeIcon, MusicIcon, NoteIcon } from '../../components/icons'
import { useSettings } from '../../data/hooks'
import { usePrefetchMyRequests } from '../../data/requestsQueries'

export default function StudentLayout() {
  const { data: settings } = useSettings()
  usePrefetchMyRequests() // 신청곡 탭을 열기 전에 미리
  return (
    <AppShell
      appName={settings?.appName ?? ''}
      homeTo="/student"
      tabs={[
        { to: '/student', label: '홈', icon: <HomeIcon />, end: true },
        { to: '/student/schedule', label: '일정', icon: <CalendarIcon /> },
        { to: '/student/requests', label: '신청곡', icon: <MusicIcon /> },
        { to: '/student/library', label: '자료실', icon: <FolderIcon /> },
        { to: '/student/records', label: '내 기록', icon: <NoteIcon /> },
      ]}
    />
  )
}
