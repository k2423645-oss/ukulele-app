import { HashRouter, Navigate, Route, Routes } from 'react-router-dom'
import { RequireRole, RoleRedirect } from './auth/RequireRole'
import Login from './pages/Login'
import AdminLayout from './pages/admin/AdminLayout'
import { AdminHome, AdminSchedule, AdminSettings, AdminSongs, AdminStudents } from './pages/admin/AdminPages'
import StudentHome from './pages/student/StudentHome'
import StudentLayout from './pages/student/StudentLayout'
import { StudentRecords, StudentSchedule, StudentSongs } from './pages/student/StudentPages'

export default function App() {
  return (
    <HashRouter>
      <Routes>
        <Route path="/" element={<RoleRedirect />} />
        <Route path="/login" element={<Login />} />

        <Route element={<RequireRole role="student" />}>
          <Route path="/student" element={<StudentLayout />}>
            <Route index element={<StudentHome />} />
            <Route path="schedule" element={<StudentSchedule />} />
            <Route path="songs" element={<StudentSongs />} />
            <Route path="records" element={<StudentRecords />} />
          </Route>
        </Route>

        <Route element={<RequireRole role="admin" />}>
          <Route path="/admin" element={<AdminLayout />}>
            <Route index element={<AdminHome />} />
            <Route path="schedule" element={<AdminSchedule />} />
            <Route path="students" element={<AdminStudents />} />
            <Route path="songs" element={<AdminSongs />} />
            <Route path="settings" element={<AdminSettings />} />
          </Route>
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </HashRouter>
  )
}
