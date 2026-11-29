import { CheckCircle2, Clock, Loader2, XCircle } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { Schemas } from '../api/http'

type Status = Schemas['JobOut']['status']

/** Job status as icon + text (never colour alone). */
export function StatusBadge({ status }: { status: Status }) {
  const { t } = useTranslation()
  const label = t(`status.${status}`)
  if (status === 'done')
    return <span className="badge badge-success"><CheckCircle2 size={14} aria-hidden />{label}</span>
  if (status === 'failed')
    return <span className="badge badge-danger"><XCircle size={14} aria-hidden />{label}</span>
  if (status === 'queued')
    return <span className="badge"><Clock size={14} aria-hidden />{label}</span>
  return (
    <span className="badge badge-info">
      <Loader2 size={14} aria-hidden className="spin-icon" />
      {label}
    </span>
  )
}
