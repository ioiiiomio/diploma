import { Globe } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { LANGUAGES } from '../i18n'

/** UI language switcher (EN / RU / KK). Persisted in localStorage by i18next. */
export function LanguageSwitcher() {
  const { i18n, t } = useTranslation()
  const current = (i18n.resolvedLanguage ?? 'en').slice(0, 2)
  return (
    <label className="btn btn-sm" style={{ gap: 6, paddingRight: 8 }}>
      <Globe size={16} aria-hidden />
      <span className="sr-only">{t('common.language')}</span>
      <select
        aria-label={t('common.language')}
        value={current}
        onChange={(e) => void i18n.changeLanguage(e.target.value)}
        style={{ border: 0, background: 'transparent', fontWeight: 650, cursor: 'pointer', outline: 'none' }}
      >
        {LANGUAGES.map((l) => (
          <option key={l} value={l}>{l.toUpperCase()}</option>
        ))}
      </select>
    </label>
  )
}
