import { HashRouter, Navigate, Route, Routes } from 'react-router-dom'
import { RequireRole, RoleRedirect } from './auth/RequireRole'
import Login from './pages/Login'
import Setup from './pages/Setup'
import AdminLayout from './pages/admin/AdminLayout'
import AdminHome from './pages/admin/AdminHome'
import AdminSettings from './pages/admin/settings/AdminSettings'
import AdminSongs from './pages/admin/songs/AdminSongs'
import AdminStudentDetail from './pages/admin/students/AdminStudentDetail'
import AdminStudentsLayout, { StudentDetailEmpty } from './pages/admin/students/AdminStudentsLayout'
import AdminSchedule from './pages/admin/schedule/AdminSchedule'
import StudentHome from './pages/student/StudentHome'
import StudentLayout from './pages/student/StudentLayout'
import { StudentRecords } from './pages/student/StudentRecords'
import StudentSchedule from './pages/student/StudentSchedule'
import { StudentSongDetail, StudentSongs } from './pages/student/StudentSongs'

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
            <Route path="songs" element={<StudentSongs />} />
            <Route path="songs/:id" element={<StudentSongDetail />} />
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
            <Route path="songs" element={<AdminSongs />} />
            <Route path="settings" element={<AdminSettings />} />
          </Route>
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </HashRouter>
  )
}
