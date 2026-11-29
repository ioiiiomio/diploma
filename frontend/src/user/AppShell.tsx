import { useQuery } from '@tanstack/react-query'
import { ChevronDown, History, LogOut, PlayCircle, Plus, Shield, User as UserIcon } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { api } from '../api/http'
import { useAuth } from '../auth/AuthContext'
import { ErrorBoundary } from '../ui/ErrorBoundary'
import { initials } from '../ui/format'
import { LanguageSwitcher } from '../ui/LanguageSwitcher'
import { Logo } from '../ui/Logo'
import { JOBS_KEY, isActive, type JobPage } from './jobsApi'
import './user.css'

function UserMenu() {
  const { t } = useTranslation()
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  if (!user) return null
  return (
    <div className="shell-menu" ref={ref}>
      <button
        type="button" className="shell-user-btn" aria-haspopup="menu" aria-expanded={open}
        aria-label={t('shell.userMenu')} onClick={() => setOpen((o) => !o)}
      >
        <span className="avatar">{initials(user.name)}</span>
        <span className="shell-user-name">{user.name}</span>
        <ChevronDown size={16} aria-hidden />
      </button>
      {open && (
        <div className="shell-popover" role="menu">
          <div className="shell-popover-head">
            <strong>{user.name}</strong>
            <span className="muted" style={{ fontSize: 13, overflowWrap: 'anywhere' }}>{user.email}</span>
            <span className="badge badge-lime" style={{ alignSelf: 'flex-start', marginTop: 6 }}>{user.plan.name}</span>
          </div>
          <Link role="menuitem" to="/profile" className="shell-menu-item" onClick={() => setOpen(false)}>
            <UserIcon size={16} aria-hidden />{t('shell.profile')}
          </Link>
          {user.role === 'admin' && (
            <Link role="menuitem" to="/admin" className="shell-menu-item" onClick={() => setOpen(false)}>
              <Shield size={16} aria-hidden />{t('shell.admin')}
            </Link>
          )}
          <button
            role="menuitem" type="button" className="shell-menu-item"
            onClick={async () => {
              setOpen(false)
              await logout()
              navigate('/')
            }}
          >
            <LogOut size={16} aria-hidden />{t('shell.logout')}
          </button>
        </div>
      )}
    </div>
  )
}

function Sidebar() {
  const { t } = useTranslation()
  const { user } = useAuth()
  const recent = useQuery({
    queryKey: [...JOBS_KEY, 'recent'],
    queryFn: () => api<JobPage>('/api/jobs?size=8'),
    refetchInterval: (q) => (q.state.data?.items.some((j) => isActive(j.status)) ? 5000 : false),
  })
  const pct = user ? Math.min(100, Math.round((user.minutes_used / Math.max(user.plan.monthly_minutes, 1)) * 100)) : 0

  return (
    <aside className="shell-sidebar" aria-label={t('shell.mainNav')}>
      <Link to="/" className="shell-logo" aria-label="SummyAI"><Logo /></Link>
      <Link to="/" className="btn btn-lime shell-new"><Plus size={18} aria-hidden />{t('shell.new')}</Link>

      <div className="shell-section-title">{t('shell.chats')}</div>
      <nav className="shell-chats">
        {recent.isLoading && [0, 1, 2, 3].map((i) => <div key={i} className="skeleton" style={{ height: 42, borderRadius: 14 }} />)}
        {recent.isError && <p className="faint" style={{ fontSize: 13, padding: '0 8px' }}>{t('shell.chatsError')}</p>}
        {recent.data?.items.length === 0 && <p className="faint" style={{ fontSize: 13, padding: '0 8px' }}>{t('shell.noChats')}</p>}
        {recent.data?.items.map((j) => (
          <NavLink key={j.id} to={`/jobs/${j.id}`} className={({ isActive: a }) => `shell-chat ${a ? 'active' : ''}`}>
            <PlayCircle size={18} aria-hidden className={j.status === 'failed' ? 'shell-chat-icon failed' : 'shell-chat-icon'} />
            <span className="shell-chat-title">{j.title}</span>
            {isActive(j.status) && <span className="spinner spinner-sm" role="status" aria-label={t(`status.${j.status}`)} />}
          </NavLink>
        ))}
      </nav>

      <div className="shell-bottom">
        <NavLink to="/history" className={({ isActive: a }) => `shell-link ${a ? 'active' : ''}`}>
          <History size={18} aria-hidden />{t('shell.history')}
        </NavLink>
        <NavLink to="/profile" className={({ isActive: a }) => `shell-link ${a ? 'active' : ''}`}>
          <UserIcon size={18} aria-hidden />{t('shell.profile')}
        </NavLink>
        {user && (
          <Link to="/profile" className="shell-usage" aria-label={t('shell.usage', { left: Math.round(user.minutes_left) })}>
            <div className="row" style={{ justifyContent: 'space-between', fontSize: 13 }}>
              <strong>{user.plan.name}</strong>
              <span className="muted">{pct}%</span>
            </div>
            <div className="progress" style={{ height: 6 }}><span style={{ width: `${pct}%` }} /></div>
            <span className="muted" style={{ fontSize: 12.5 }}>{t('shell.usage', { left: Math.round(user.minutes_left) })}</span>
          </Link>
        )}
      </div>
    </aside>
  )
}

/** Signed-in layout: sidebar (recent recordings, history, profile) + top bar + page content. */
export default function AppShell({ children }: { children?: ReactNode }) {
  const { t } = useTranslation()
  const location = useLocation()
  return (
    <div className="shell">
      <Sidebar />
      <div className="shell-main">
        <header className="shell-topbar">
          <div className="spacer" />
          <LanguageSwitcher />
          <UserMenu />
        </header>
        <main className="shell-content">
          <ErrorBoundary
            key={location.pathname}
            fallback={(reset) => (
              <div className="card empty" role="alert">
                <h2>{t('shell.errorTitle')}</h2>
                <p>{t('shell.errorText')}</p>
                <button type="button" className="btn btn-primary" onClick={reset}>{t('common.retry')}</button>
              </div>
            )}
          >
            {children ?? <Outlet />}
          </ErrorBoundary>
        </main>
      </div>
    </div>
  )
}
