import { ArrowLeft, ChevronDown, Layers, LayoutDashboard, LogOut, Play, Search, Users } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { Logo } from '../ui/Logo'
import { Avatar } from './components/Avatar'
import './admin.css'

const NAV = [
  { to: '/admin', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/admin/users', label: 'Users', icon: Users, end: false },
  { to: '/admin/subscriptions', label: 'Subscriptions', icon: Layers, end: false },
  { to: '/admin/jobs', label: 'Jobs', icon: Play, end: false },
]

export default function AdminLayout() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const searchRef = useRef<HTMLInputElement>(null)
  const [term, setTerm] = useState('')
  const [menuOpen, setMenuOpen] = useState(false)
  const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)

  useEffect(() => {
    document.title = 'SummyAI Admin'
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        searchRef.current?.focus()
        searchRef.current?.select()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  useEffect(() => {
    if (!menuOpen) return
    const onDown = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest('.adm-user')) setMenuOpen(false)
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMenuOpen(false)
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [menuOpen])

  const doSearch = (e: React.FormEvent) => {
    e.preventDefault()
    const q = term.trim()
    navigate(q ? `/admin/users?q=${encodeURIComponent(q)}` : '/admin/users')
    searchRef.current?.blur()
  }

  const doLogout = async () => {
    await logout()
    navigate('/login')
  }

  return (
    <div className="adm-shell">
      <aside className="adm-side">
        <Link to="/admin" className="adm-logo" aria-label="SummyAI admin home"><Logo size={30} /></Link>
        <nav aria-label="Admin" className="adm-nav">
          {NAV.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end}>
              <Icon size={20} aria-hidden />
              {label}
            </NavLink>
          ))}
        </nav>
        <div className="spacer" />
        <Link to="/" className="adm-back"><ArrowLeft size={18} aria-hidden />Back to app</Link>
      </aside>

      <div className="adm-main">
        <header className="adm-topbar">
          <form className="adm-search" role="search" onSubmit={doSearch}>
            <Search size={18} aria-hidden />
            <input
              ref={searchRef} type="search" value={term} onChange={(e) => setTerm(e.target.value)}
              placeholder="Search user by email…" aria-label="Search user by email"
            />
            <kbd aria-hidden>{isMac ? '⌘ K' : 'Ctrl K'}</kbd>
          </form>
          <div className="spacer" />
          <div className="adm-user">
            <button
              type="button" className="adm-user-btn" aria-haspopup="menu" aria-expanded={menuOpen}
              onClick={() => setMenuOpen((o) => !o)}
            >
              <Avatar name={user?.name} email={user?.email} size={34} />
              <span>{user?.name || 'Admin'}</span>
              <ChevronDown size={16} aria-hidden />
            </button>
            {menuOpen && (
              <div className="adm-user-menu" role="menu">
                <div className="adm-user-meta"><strong>{user?.name}</strong><span className="muted">{user?.email}</span></div>
                <Link to="/" role="menuitem" className="adm-menu-item" onClick={() => setMenuOpen(false)}>
                  <ArrowLeft size={16} aria-hidden />Back to app
                </Link>
                <button type="button" role="menuitem" className="adm-menu-item" onClick={() => void doLogout()}>
                  <LogOut size={16} aria-hidden />Log out
                </button>
              </div>
            )}
          </div>
        </header>
        <main className="adm-content" id="admin-main">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
