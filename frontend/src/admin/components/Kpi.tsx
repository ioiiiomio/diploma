import type { ReactNode } from 'react'

export function Kpi({
  icon, label, value, note, tone = 'indigo',
}: { icon: ReactNode; label: string; value: string; note?: string; tone?: 'indigo' | 'red' | 'lime' }) {
  return (
    <div className="adm-card adm-kpi">
      <div className="adm-kpi-head">
        <span className={`adm-kpi-icon adm-tone-${tone}`} aria-hidden>{icon}</span>
        <span className="adm-kpi-label">{label}</span>
      </div>
      <div className="adm-kpi-value">{value}</div>
      {note && <div className="adm-kpi-note">{note}</div>}
    </div>
  )
}
