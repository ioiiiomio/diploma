import type { Schemas } from '../api/http'

export type Sub = Schemas['SubscriptionOut']
export type Activity = Schemas['ActivityOut']
export type JobStatus = Schemas['AdminJobOut']['status']

const DAY = 86_400_000

// ------------------------------------------------------------------ formatting

const nf = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 })
export const fmtNum = (n: number): string => nf.format(n)

export function fmtDate(iso: string | null | undefined): string {
  if (!iso) return '—'
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric' })
}

export function fmtDateTime(iso: string | null | undefined): string {
  if (!iso) return '—'
  return new Date(iso).toLocaleString('en-US', {
    month: 'short', day: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false,
  })
}

/** "Nov 26, 14:32" — compact timestamp for dense tables */
export function fmtDateShort(iso: string | null | undefined): string {
  if (!iso) return '—'
  return new Date(iso).toLocaleString('en-US', { month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false })
}

/** 2710 -> "45:10", 4327 -> "1:12:07" */
export function fmtDuration(sec: number | null | undefined): string {
  if (sec == null) return '—'
  const s = Math.round(sec)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const r = s % 60
  const pad = (n: number) => String(n).padStart(2, '0')
  return h ? `${h}:${pad(m)}:${pad(r)}` : `${m}:${pad(r)}`
}

/** Wall-clock processing time of a job: "4 min 18 s". "—" while unfinished. */
export function fmtProcessing(startedAt: string | null, finishedAt: string | null): string {
  if (!startedAt || !finishedAt) return '—'
  const s = Math.max(Math.round((new Date(finishedAt).getTime() - new Date(startedAt).getTime()) / 1000), 0)
  if (s < 1) return '< 1 s'
  if (s < 60) return `${s} s`
  if (s < 3600) return `${Math.floor(s / 60)} min ${s % 60} s`
  return `${Math.floor(s / 3600)} h ${Math.floor((s % 3600) / 60)} min`
}

export function timeAgo(iso: string | null | undefined, now: number = Date.now()): string {
  if (!iso) return '—'
  const diff = now - new Date(iso).getTime()
  const min = Math.floor(diff / 60_000)
  if (min < 1) return 'just now'
  if (min < 60) return `${min} min ago`
  const h = Math.floor(min / 60)
  if (h < 24) return `${h} h ago`
  const d = Math.floor(h / 24)
  if (d < 7) return `${d} d ago`
  return fmtDate(iso)
}

/** Relative for the last 48 h, a date after that ("Today, 11:24" style is avoided on purpose: it needs a locale clock). */
export function lastActive(iso: string | null | undefined, now: number = Date.now()): string {
  if (!iso) return 'Never'
  return now - new Date(iso).getTime() < 2 * DAY ? timeAgo(iso, now) : fmtDate(iso)
}

export function daysUntil(iso: string, now: number = Date.now()): number {
  return Math.ceil((new Date(iso).getTime() - now) / DAY)
}

/** Date input value (YYYY-MM-DD, local) `days` from `from`. */
export function dateInputValue(days: number, from: Date = new Date()): string {
  const d = new Date(from.getTime() + days * DAY)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

/** YYYY-MM-DD (local) -> ISO datetime at the end of that local day. */
export function endOfDayISO(dateValue: string): string {
  const [y, m, d] = dateValue.split('-').map(Number)
  return new Date(y, m - 1, d, 23, 59, 59).toISOString()
}

// ------------------------------------------------------------------ people

export function initials(name: string | null | undefined, email?: string | null): string {
  const words = (name ?? '').trim().split(/\s+/).filter(Boolean)
  if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase()
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase()
  return (email ?? '?').slice(0, 2).toUpperCase()
}

const PALETTE = [
  { bg: '#e0e3ff', fg: '#2b2bb8' }, { bg: '#ffe6d5', fg: '#9a4a12' }, { bg: '#dff5d0', fg: '#2b6b12' },
  { bg: '#dcefff', fg: '#1c5a8f' }, { bg: '#ffe0ec', fg: '#a02a5c' }, { bg: '#fff3c4', fg: '#7a5a00' },
  { bg: '#d5f3ef', fg: '#0b6660' }, { bg: '#ece0ff', fg: '#5b2bb0' },
]

/** Stable pastel colour pair for a name/email. */
export function avatarColor(seed: string): { bg: string; fg: string } {
  let h = 0
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return PALETTE[h % PALETTE.length]
}

// ------------------------------------------------------------------ subscriptions

export type DerivedSubStatus = 'active' | 'expiring' | 'expired' | 'cancelled'

/** Display status: an active subscription ending within `windowDays` is "expiring soon". */
export function deriveSubscriptionStatus(
  sub: Pick<Sub, 'status' | 'expires_at'>, now: number = Date.now(), windowDays = 7,
): DerivedSubStatus {
  if (sub.status !== 'active') return sub.status
  if (sub.expires_at) {
    const left = new Date(sub.expires_at).getTime() - now
    if (left <= 0) return 'expired'
    if (left <= windowDays * DAY) return 'expiring'
  }
  return 'active'
}

// ------------------------------------------------------------------ jobs

export const IN_PROGRESS: JobStatus[] = ['queued', 'transcribing', 'scoring', 'summarizing']
export const isInProgress = (s: JobStatus): boolean => IN_PROGRESS.includes(s)

export const MODE_LABEL = { filtered: 'Filtered', baseline: 'Baseline', both: 'Compare' } as const

// ------------------------------------------------------------------ pagination

export function pageWindow(page: number, pages: number): (number | '…')[] {
  if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1)
  if (page <= 4) return [1, 2, 3, 4, 5, '…', pages]
  if (page >= pages - 3) return [1, '…', pages - 4, pages - 3, pages - 2, pages - 1, pages]
  return [1, '…', page - 1, page, page + 1, '…', pages]
}

// ------------------------------------------------------------------ activity

export type ActivityKind = 'signup' | 'login' | 'upload' | 'done' | 'failed' | 'export' | 'delete' | 'plan' | 'block' | 'unblock' | 'role' | 'other'

const str = (v: unknown): string => (typeof v === 'string' ? v : '')

export function describeActivity(e: Pick<Activity, 'type' | 'meta'>): { kind: ActivityKind; title: string; detail: string } {
  const m = e.meta ?? {}
  const dur = typeof m.duration_sec === 'number' ? fmtDuration(m.duration_sec) : ''
  const lang = str(m.lang).toUpperCase()
  const mode = m.mode === 'filtered' || m.mode === 'baseline' || m.mode === 'both' ? MODE_LABEL[m.mode] : ''
  const by = str(m.admin_email) ? `By ${str(m.admin_email)}` : ''
  const join = (...p: string[]) => p.filter(Boolean).join(' · ')
  switch (e.type) {
    case 'login':
      return m.method === 'register'
        ? { kind: 'signup', title: 'New user signed up', detail: '' }
        : { kind: 'login', title: 'User logged in', detail: '' }
    case 'upload':
      return { kind: 'upload', title: 'Audio uploaded', detail: join(dur, lang, mode) }
    case 'job_done':
      return { kind: 'done', title: 'Job completed', detail: join(dur, lang, mode) }
    case 'job_failed':
      return { kind: 'failed', title: 'Job failed', detail: str(m.error) }
    case 'export':
      return { kind: 'export', title: 'Result exported', detail: str(m.format).toUpperCase() }
    case 'delete':
      return { kind: 'delete', title: 'Job deleted', detail: str(m.title) }
    case 'plan_changed':
      return {
        kind: 'plan',
        title: `Plan changed: ${str(m.from_plan) || '—'} → ${str(m.to_plan) || '—'}`,
        detail: join(by, m.expires_at ? `until ${fmtDate(str(m.expires_at))}` : ''),
      }
    case 'user_blocked':
      return { kind: 'block', title: 'User blocked', detail: by }
    case 'user_unblocked':
      return { kind: 'unblock', title: 'User unblocked', detail: by }
    case 'role_changed':
      return { kind: 'role', title: `Role changed: ${str(m.from_role)} → ${str(m.to_role)}`, detail: by }
    default:
      return { kind: 'other', title: e.type.replace(/_/g, ' '), detail: '' }
  }
}

export const ACTIVITY_TYPES = [
  'login', 'upload', 'job_done', 'job_failed', 'export', 'delete', 'plan_changed', 'user_blocked', 'user_unblocked', 'role_changed',
] as const

/** True when the given local day (YYYY-MM-DD) has not completely passed yet. */
export const isFutureDay = (dateValue: string): boolean => new Date(endOfDayISO(dateValue)).getTime() > Date.now()

/** Default expiry for "Extend": 30 days after the current expiry (if still in the future), otherwise after today. */
export function extendExpiryValue(expiresAt: string | null, now: number = Date.now()): string {
  const base = expiresAt && new Date(expiresAt).getTime() > now ? new Date(expiresAt) : new Date(now)
  return dateInputValue(30, base)
}

/** Rounds a chart axis maximum to a "nice" value so that 4 ticks land on whole numbers. */
export function niceAxis(max: number): { step: number; top: number } {
  const rough = Math.max(max, 1) / 4
  const pow = 10 ** Math.floor(Math.log10(rough))
  const frac = rough / pow
  const nice = frac <= 1 ? 1 : frac <= 2 ? 2 : frac <= 5 ? 5 : 10
  const step = Math.max(nice * pow, 1)
  return { step, top: step * 4 }
}

export const SEGMENT_COLORS = ['#6a6af0', '#d3f55b', '#38bdf8', '#f5a524', '#f06292']
