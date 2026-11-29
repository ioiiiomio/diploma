import { SearchX } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'

export default function NotFound() {
  const { t } = useTranslation()
  return (
    <div className="user-center">
      <div className="card empty" style={{ maxWidth: 480 }}>
        <SearchX size={40} aria-hidden color="var(--indigo)" />
        <h1 style={{ fontSize: 24 }}>{t('notFound.title')}</h1>
        <p>{t('notFound.text')}</p>
        <Link to="/" className="btn btn-primary" style={{ marginTop: 8 }}>{t('notFound.home')}</Link>
      </div>
    </div>
  )
}
