import type { ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from './AuthContext'

export function FullPageSpinner() {
  return (
    <div style={{ display: 'grid', placeItems: 'center', height: '100vh' }} role="status" aria-live="polite">
      <span className="spinner" />
    </div>
  )
}

/** Any signed-in user; otherwise redirect to /login and come back afterwards. */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { user, isLoading } = useAuth()
  const loc = useLocation()
  if (isLoading) return <FullPageSpinner />
  if (!user) return <Navigate to="/login" replace state={{ from: loc.pathname + loc.search }} />
  return <>{children}</>
}

/** Admins only. Non-admins are sent to the app home (the API also answers 403). */
export function RequireAdmin({ children }: { children: ReactNode }) {
  const { user, isLoading } = useAuth()
  const loc = useLocation()
  if (isLoading) return <FullPageSpinner />
  if (!user) return <Navigate to="/login" replace state={{ from: loc.pathname + loc.search }} />
  if (user.role !== 'admin') return <Navigate to="/" replace />
  return <>{children}</>
}
