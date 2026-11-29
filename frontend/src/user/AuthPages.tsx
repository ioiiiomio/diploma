import { Eye, EyeOff, Lock, Mail, User as UserIcon } from 'lucide-react'
import { useState, type FormEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { errorMessage } from '../api/errors'
import { useAuth } from '../auth/AuthContext'
import { LanguageSwitcher } from '../ui/LanguageSwitcher'
import { Logo } from '../ui/Logo'
import './user.css'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function AuthLayout({ title, subtitle, children, footer }: { title: string; subtitle: string; children: ReactNode; footer: ReactNode }) {
  return (
    <div className="auth-page">
      <header className="auth-top">
        <Link to="/" aria-label="SummyAI"><Logo /></Link>
        <LanguageSwitcher />
      </header>
      <main className="auth-card card">
        <div className="auth-logo"><Logo size={32} /></div>
        <h1>{title}</h1>
        <p className="muted auth-subtitle">{subtitle}</p>
        {children}
        <p className="auth-footer">{footer}</p>
      </main>
    </div>
  )
}

function IconInput({
  id, label, icon, error, children,
}: { id: string; label: string; icon: ReactNode; error?: string; children: ReactNode }) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="icon-input">
        <span className="icon-input-icon" aria-hidden>{icon}</span>
        {children}
      </div>
      {error && <span className="field-error" id={`${id}-error`}>{error}</span>}
    </div>
  )
}

function PasswordInput({
  id, value, onChange, autoComplete, invalid, describedBy,
}: { id: string; value: string; onChange: (v: string) => void; autoComplete: string; invalid: boolean; describedBy?: string }) {
  const { t } = useTranslation()
  const [show, setShow] = useState(false)
  return (
    <>
      <input
        id={id} className="input icon-input-field" type={show ? 'text' : 'password'} value={value}
        autoComplete={autoComplete} aria-invalid={invalid} aria-describedby={describedBy}
        onChange={(e) => onChange(e.target.value)}
      />
      <button
        type="button" className="icon-input-toggle" onClick={() => setShow((s) => !s)}
        aria-label={show ? t('auth.hidePassword') : t('auth.showPassword')} aria-pressed={show}
      >
        {show ? <EyeOff size={18} aria-hidden /> : <Eye size={18} aria-hidden />}
      </button>
    </>
  )
}

function useRedirectTarget(): string {
  const loc = useLocation()
  const from = (loc.state as { from?: string } | null)?.from
  return from && from.startsWith('/') ? from : '/'
}

export function LoginPage() {
  const { t } = useTranslation()
  const { user, login } = useAuth()
  const navigate = useNavigate()
  const target = useRedirectTarget()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({})
  const [serverError, setServerError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  if (user) return <Navigate to={target} replace />

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const next: typeof errors = {}
    if (!EMAIL_RE.test(email.trim())) next.email = t('auth.errors.emailInvalid')
    if (!password) next.password = t('auth.errors.passwordRequired')
    setErrors(next)
    setServerError(null)
    if (Object.keys(next).length) return
    setBusy(true)
    try {
      await login(email.trim(), password)
      navigate(target, { replace: true })
    } catch (err) {
      setServerError(errorMessage(t, err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthLayout
      title={t('auth.loginTitle')} subtitle={t('auth.loginSubtitle')}
      footer={<>{t('auth.noAccount')} <Link to="/register" state={{ from: target }}>{t('auth.signUp')}</Link></>}
    >
      <form onSubmit={submit} noValidate className="auth-form">
        <IconInput id="login-email" label={t('auth.email')} icon={<Mail size={18} />} error={errors.email}>
          <input
            id="login-email" className="input icon-input-field" type="email" autoComplete="email" value={email}
            aria-invalid={!!errors.email} aria-describedby={errors.email ? 'login-email-error' : undefined}
            onChange={(e) => setEmail(e.target.value)}
          />
        </IconInput>
        <IconInput id="login-password" label={t('auth.password')} icon={<Lock size={18} />} error={errors.password}>
          <PasswordInput
            id="login-password" value={password} onChange={setPassword} autoComplete="current-password"
            invalid={!!errors.password} describedBy={errors.password ? 'login-password-error' : undefined}
          />
        </IconInput>
        {serverError && <div className="alert alert-danger" role="alert">{serverError}</div>}
        <button type="submit" className="btn btn-primary auth-submit" disabled={busy}>
          {busy && <span className="spinner spinner-sm spinner-light" aria-hidden />}
          {t('auth.loginSubmit')}
        </button>
      </form>
    </AuthLayout>
  )
}

export function RegisterPage() {
  const { t } = useTranslation()
  const { user, register } = useAuth()
  const navigate = useNavigate()
  const target = useRedirectTarget()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [errors, setErrors] = useState<{ name?: string; email?: string; password?: string }>({})
  const [serverError, setServerError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  if (user) return <Navigate to={target} replace />

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const next: typeof errors = {}
    if (!name.trim()) next.name = t('auth.errors.nameRequired')
    if (!EMAIL_RE.test(email.trim())) next.email = t('auth.errors.emailInvalid')
    if (password.length < 8) next.password = t('auth.errors.passwordShort')
    setErrors(next)
    setServerError(null)
    if (Object.keys(next).length) return
    setBusy(true)
    try {
      await register(email.trim(), password, name.trim())
      navigate(target, { replace: true })
    } catch (err) {
      setServerError(errorMessage(t, err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthLayout
      title={t('auth.registerTitle')} subtitle={t('auth.registerSubtitle')}
      footer={<>{t('auth.haveAccount')} <Link to="/login" state={{ from: target }}>{t('auth.logIn')}</Link></>}
    >
      <form onSubmit={submit} noValidate className="auth-form">
        <IconInput id="reg-name" label={t('auth.name')} icon={<UserIcon size={18} />} error={errors.name}>
          <input
            id="reg-name" className="input icon-input-field" autoComplete="name" value={name}
            aria-invalid={!!errors.name} aria-describedby={errors.name ? 'reg-name-error' : undefined}
            onChange={(e) => setName(e.target.value)}
          />
        </IconInput>
        <IconInput id="reg-email" label={t('auth.email')} icon={<Mail size={18} />} error={errors.email}>
          <input
            id="reg-email" className="input icon-input-field" type="email" autoComplete="email" value={email}
            aria-invalid={!!errors.email} aria-describedby={errors.email ? 'reg-email-error' : undefined}
            onChange={(e) => setEmail(e.target.value)}
          />
        </IconInput>
        <IconInput id="reg-password" label={t('auth.password')} icon={<Lock size={18} />} error={errors.password}>
          <PasswordInput
            id="reg-password" value={password} onChange={setPassword} autoComplete="new-password"
            invalid={!!errors.password} describedBy={errors.password ? 'reg-password-error' : 'reg-password-hint'}
          />
        </IconInput>
        <span id="reg-password-hint" className="faint" style={{ fontSize: 13, marginTop: -6 }}>{t('auth.passwordHint')}</span>
        {serverError && <div className="alert alert-danger" role="alert">{serverError}</div>}
        <button type="submit" className="btn btn-primary auth-submit" disabled={busy}>
          {busy && <span className="spinner spinner-sm spinner-light" aria-hidden />}
          {t('auth.registerSubmit')}
        </button>
      </form>
    </AuthLayout>
  )
}
