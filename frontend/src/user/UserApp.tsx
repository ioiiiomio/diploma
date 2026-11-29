import { Navigate, Route, Routes } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { FullPageSpinner, RequireAuth } from '../auth/guards'
import AppShell from './AppShell'
import HistoryPage from './HistoryPage'
import JobPage from './JobPage'
import Landing from './Landing'
import { LoginPage, RegisterPage } from './AuthPages'
import NotFound from './NotFound'
import ProfilePage from './ProfilePage'
import UploadPage from './UploadPage'

/** `/` is the landing page for visitors and the upload screen for signed-in users. */
function Home() {
  const { user, isLoading } = useAuth()
  if (isLoading) return <FullPageSpinner />
  if (!user) return <Landing />
  return (
    <AppShell>
      <UploadPage />
    </AppShell>
  )
}

export default function UserApp() {
  return (
    <Routes>
      <Route index element={<Home />} />
      <Route path="login" element={<LoginPage />} />
      <Route path="register" element={<RegisterPage />} />
      <Route element={<RequireAuth><AppShell /></RequireAuth>}>
        <Route path="jobs/:id" element={<JobPage />} />
        <Route path="history" element={<HistoryPage />} />
        <Route path="profile" element={<ProfilePage />} />
      </Route>
      <Route path="home" element={<Navigate to="/" replace />} />
      <Route path="*" element={<NotFound />} />
    </Routes>
  )
}
