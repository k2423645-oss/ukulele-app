import { HashRouter, Navigate, Route, Routes } from 'react-router-dom'
import { RequireRole, RoleRedirect } from './auth/RequireRole'
import Login from './pages/Login'
import Setup from './pages/Setup'
import AdminLayout from './pages/admin/AdminLayout'
import AdminHome from './pages/admin/AdminHome'
import AdminSettings from './pages/admin/settings/AdminSettings'
import AdminRequests from './pages/admin/requests/AdminRequests'
import AdminStudentDetail from './pages/admin/students/AdminStudentDetail'
import AdminStudentsLayout, { StudentDetailEmpty } from './pages/admin/students/AdminStudentsLayout'
import AdminSchedule from './pages/admin/schedule/AdminSchedule'
import StudentHome from './pages/student/StudentHome'
import StudentLayout from './pages/student/StudentLayout'
import { StudentRecords } from './pages/student/StudentRecords'
import StudentSchedule from './pages/student/StudentSchedule'
import StudentRequests from './pages/student/StudentRequests'
import StudentLibrary from './pages/student/StudentLibrary'
import AdminLibrary from './pages/admin/library/AdminLibrary'

export default function App() {
  return (
    <HashRouter>
      <Routes>
        <Route path="/" element={<RoleRedirect />} />
        <Route path="/login" element={<Login />} />
        <Route path="/setup" element={<Setup />} />

        <Route element={<RequireRole role="student" />}>
          <Route path="/student" element={<StudentLayout />}>
            <Route index element={<StudentHome />} />
            <Route path="schedule" element={<StudentSchedule />} />
            {/* 신청곡은 구글 시트 (SPEC 7.5), 자료실 PDF 는 구글 드라이브 (SPEC 7.6). 옛 레슨곡은 자료실로 옮김 */}
            <Route path="requests" element={<StudentRequests />} />
            <Route path="library" element={<StudentLibrary />} />
            <Route path="records" element={<StudentRecords />} />
          </Route>
        </Route>

        <Route element={<RequireRole role="admin" />}>
          <Route path="/admin" element={<AdminLayout />}>
            <Route index element={<AdminHome />} />
            <Route path="schedule" element={<AdminSchedule />} />
            <Route path="students" element={<AdminStudentsLayout />}>
              <Route index element={<StudentDetailEmpty />} />
              <Route path=":id" element={<AdminStudentDetail />} />
            </Route>
            <Route path="requests" element={<AdminRequests />} />
            <Route path="library" element={<AdminLibrary />} />
            <Route path="settings" element={<AdminSettings />} />
          </Route>
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </HashRouter>
  )
}
