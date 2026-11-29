import { Check, X } from 'lucide-react'
import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../auth/AuthContext'
import { formatDate, formatDateTime, formatMinutes, initials } from '../ui/format'
import './user.css'

export default function ProfilePage() {
  const { t, i18n } = useTranslation()
  const { user, refresh } = useAuth()

  useEffect(() => {
    void refresh() // numbers may have changed since the last fetch
  }, [refresh])

  if (!user) return <div className="skeleton" style={{ height: 200, borderRadius: 24 }} />

  const { plan } = user
  const pct = Math.min(100, Math.round((user.minutes_used / Math.max(plan.monthly_minutes, 1)) * 100))
  const price = Number(plan.price)

  return (
    <div className="profile">
      <h1>{t('profile.title')}</h1>

      <section className="card profile-head">
        <span className="avatar avatar-lg">{initials(user.name)}</span>
        <div style={{ minWidth: 0 }}>
          <h2 style={{ overflowWrap: 'anywhere' }}>{user.name}</h2>
          <p className="muted" style={{ overflowWrap: 'anywhere' }}>{user.email}</p>
        </div>
        <span className={`badge ${user.role === 'admin' ? 'badge-info' : ''}`}>{t(`profile.role.${user.role}`)}</span>
        <dl className="profile-facts">
          <div><dt>{t('profile.memberSince')}</dt><dd>{formatDate(user.created_at, i18n.language)}</dd></div>
          <div><dt>{t('profile.lastLogin')}</dt><dd>{formatDateTime(user.last_login_at, i18n.language)}</dd></div>
        </dl>
      </section>

      <div className="profile-grid">
        <section className="card" aria-labelledby="plan-h">
          <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start', gap: 16 }}>
            <div>
              <h3 id="plan-h" className="muted" style={{ fontSize: 14, fontWeight: 600 }}>{t('profile.plan')}</h3>
              <div className="profile-plan-name">{plan.name}</div>
            </div>
            {price > 0 && <span className="badge badge-lime">{t('profile.price', { price: plan.price })}</span>}
          </div>
          <ul className="profile-limits">
            <li><span>{t('profile.limits.monthly')}</span><strong>{t('profile.minutes', { n: plan.monthly_minutes })}</strong></li>
            <li><span>{t('profile.limits.maxFile')}</span><strong>{t('profile.minutes', { n: plan.max_file_minutes })}</strong></li>
            <li>
              <span>{t('profile.limits.compare')}</span>
              <strong className="row" style={{ gap: 6 }}>
                {plan.compare_mode_allowed ? <Check size={16} color="var(--success)" aria-hidden /> : <X size={16} color="var(--danger)" aria-hidden />}
                {plan.compare_mode_allowed ? t('profile.limits.yes') : t('profile.limits.no')}
              </strong>
            </li>
            <li><span>{t('profile.expires')}</span><strong>{user.expires_at ? formatDate(user.expires_at, i18n.language) : t('profile.never')}</strong></li>
          </ul>
          <p className="faint" style={{ fontSize: 13 }}>{t('profile.priceNote')}</p>
        </section>

        <section className="card" aria-labelledby="usage-h">
          <h3 id="usage-h" className="muted" style={{ fontSize: 14, fontWeight: 600 }}>{t('profile.usage')}</h3>
          <div className="profile-usage-num">
            {formatMinutes(user.minutes_used)}<span className="muted"> / {plan.monthly_minutes} {t('common.minutesShort')}</span>
          </div>
          <div className="progress progress-lg" role="progressbar" aria-labelledby="usage-h" aria-valuemin={0} aria-valuemax={plan.monthly_minutes} aria-valuenow={Math.round(user.minutes_used)}>
            <span style={{ width: `${pct}%` }} />
          </div>
          <div className="row" style={{ justifyContent: 'space-between', marginTop: 10, flexWrap: 'wrap', fontSize: 14 }}>
            <span className="muted">{t('profile.usedOf', { used: formatMinutes(user.minutes_used), total: plan.monthly_minutes })}</span>
            <strong>{t('profile.left', { left: formatMinutes(user.minutes_left) })}</strong>
          </div>
        </section>
      </div>
    </div>
  )
}
