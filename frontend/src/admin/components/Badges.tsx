import { CircleCheck, CircleX, Clock, Crown, Layers, LoaderCircle, CalendarClock, Ban } from 'lucide-react'
import type { Schemas } from '../../api/http'
import { deriveSubscriptionStatus, MODE_LABEL, isInProgress } from '../utils'

export function PlanBadge({ plan }: { plan: { code: string; name: string } }) {
  const pro = plan.code !== 'free'
  return (
    <span className={`adm-badge ${pro ? 'adm-badge-pro' : 'adm-badge-free'}`}>
      {pro ? <Crown size={14} aria-hidden /> : <Layers size={14} aria-hidden />}
      {plan.name}
    </span>
  )
}

export function UserStatusBadge({ status }: { status: 'active' | 'blocked' }) {
  return (
    <span className={`adm-badge ${status === 'active' ? 'adm-badge-success' : 'adm-badge-danger'}`}>
      <span className="adm-dot" aria-hidden />
      {status === 'active' ? 'Active' : 'Blocked'}
    </span>
  )
}

export function JobStatusBadge({ job }: { job: Pick<Schemas['AdminJobOut'], 'status' | 'progress'> }) {
  if (job.status === 'done')
    return <span className="adm-badge adm-badge-success"><CircleCheck size={14} aria-hidden />Done</span>
  if (job.status === 'failed')
    return <span className="adm-badge adm-badge-danger"><CircleX size={14} aria-hidden />Failed</span>
  if (job.status === 'queued')
    return <span className="adm-badge adm-badge-neutral"><Clock size={14} aria-hidden />Queued</span>
  if (isInProgress(job.status))
    return (
      <span className="adm-badge adm-badge-info" title={`${job.status} · ${job.progress}%`}>
        <LoaderCircle size={14} className="adm-spin" aria-hidden />
        Processing
        <span className="sr-only"> ({job.status}, {job.progress}%)</span>
      </span>
    )
  return <span className="adm-badge adm-badge-neutral">{job.status}</span>
}

export function SubStatusBadge({ sub }: { sub: Pick<Schemas['SubscriptionOut'], 'status' | 'expires_at'> }) {
  const s = deriveSubscriptionStatus(sub)
  if (s === 'active') return <span className="adm-badge adm-badge-success"><CircleCheck size={14} aria-hidden />Active</span>
  if (s === 'expiring') return <span className="adm-badge adm-badge-warning"><CalendarClock size={14} aria-hidden />Expiring soon</span>
  if (s === 'expired') return <span className="adm-badge adm-badge-danger"><CircleX size={14} aria-hidden />Expired</span>
  return <span className="adm-badge adm-badge-neutral"><Ban size={14} aria-hidden />Cancelled</span>
}

const LANG_CLASS = { en: 'adm-lang-en', ru: 'adm-lang-ru', kk: 'adm-lang-kk' } as const
export function LangBadge({ lang }: { lang: 'en' | 'ru' | 'kk' }) {
  return <span className={`adm-lang ${LANG_CLASS[lang]}`}>{lang.toUpperCase()}</span>
}

const MODE_CLASS = { filtered: 'adm-mode-filtered', baseline: 'adm-mode-baseline', both: 'adm-mode-both' } as const
export function ModeBadge({ mode }: { mode: 'filtered' | 'baseline' | 'both' }) {
  return <span className={`adm-mode ${MODE_CLASS[mode]}`}>{MODE_LABEL[mode]}</span>
}
