import { CircleExclamationPoint } from 'lucide-react'
import type { ReactNode } from 'react'

export function EmptyState({ icon, title, text }: { icon: ReactNode; title: string; text?: string }) {
  return (
    <div className="adm-empty">
      <span className="adm-empty-icon" aria-hidden>{icon}</span>
      <strong>{title}</strong>
      {text && <span className="muted">{text}</span>}
    </div>
  )
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="adm-empty" role="alert">
      <span className="adm-empty-icon adm-tone-red" aria-hidden><CircleExclamationPoint size={22} /></span>
      <strong>Couldn’t load data</strong>
      <span className="muted">{message}</span>
      {onRetry && <button type="button" className="btn btn-sm" onClick={onRetry}>Try again</button>}
    </div>
  )
}

export function TableSkeleton({ rows = 6, cols = 6 }: { rows?: number; cols?: number }) {
  return (
    <div className="adm-skel-table" role="status" aria-label="Loading">
      {Array.from({ length: rows }, (_, r) => (
        <div className="adm-skel-row" key={r}>
          {Array.from({ length: cols }, (_, c) => (
            <span className="skeleton" key={c} style={{ height: 16, flex: c === 0 ? 2 : 1 }} />
          ))}
        </div>
      ))}
    </div>
  )
}
