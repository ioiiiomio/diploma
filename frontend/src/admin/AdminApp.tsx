import { Navigate, Route, Routes } from 'react-router-dom'
import AdminLayout from './AdminLayout'
import DashboardPage from './pages/DashboardPage'
import JobsPage from './pages/JobsPage'
import SubscriptionsPage from './pages/SubscriptionsPage'
import UserDetailPage from './pages/UserDetailPage'
import UsersPage from './pages/UsersPage'

/** Admin panel (English only). Mounted by App.tsx at /admin/* behind RequireAdmin. */
export default function AdminApp() {
  return (
    <Routes>
      <Route element={<AdminLayout />}>
        <Route index element={<DashboardPage />} />
        <Route path="users" element={<UsersPage />} />
        <Route path="users/:id" element={<UserDetailPage />} />
        <Route path="subscriptions" element={<SubscriptionsPage />} />
        <Route path="jobs" element={<JobsPage />} />
        <Route path="*" element={<Navigate to="/admin" replace />} />
      </Route>
    </Routes>
  )
}
