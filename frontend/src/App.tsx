import { lazy, Suspense } from 'react'
import { Route, Routes } from 'react-router-dom'
import { FullPageSpinner, RequireAdmin } from './auth/guards'
import UserApp from './user/UserApp'

// The admin panel is English-only and only loaded for admins.
const AdminApp = lazy(() => import('./admin/AdminApp'))

export default function App() {
  return (
    <Routes>
      <Route
        path="/admin/*"
        element={
          <RequireAdmin>
            <Suspense fallback={<FullPageSpinner />}>
              <AdminApp />
            </Suspense>
          </RequireAdmin>
        }
      />
      {/* everything else: landing, login, upload, jobs, history, profile */}
      <Route path="/*" element={<UserApp />} />
    </Routes>
  )
}
