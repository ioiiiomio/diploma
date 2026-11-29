import { fmtNum } from '../utils'

export interface DonutSegment {
  label: string
  value: number
  color: string
}

const R = 58
const C = 2 * Math.PI * R

/** Plain-SVG donut with the total in the middle. */
export function Donut({ segments, centerLabel }: { segments: DonutSegment[]; centerLabel: string }) {
  const total = segments.reduce((s, x) => s + x.value, 0)
  let offset = 0
  return (
    <div className="adm-donut">
      <svg viewBox="0 0 160 160" role="img" aria-label={`${centerLabel}: ${segments.map((s) => `${s.label} ${s.value}`).join(', ')}`}>
        <circle cx="80" cy="80" r={R} fill="none" strokeWidth="24" className="adm-donut-track" />
        {total > 0 &&
          segments.map((s) => {
            const len = (s.value / total) * C
            const el = (
              <circle
                key={s.label} cx="80" cy="80" r={R} fill="none" stroke={s.color} strokeWidth="24"
                strokeDasharray={`${len} ${C - len}`} strokeDashoffset={-offset} transform="rotate(-90 80 80)"
              />
            )
            offset += len
            return el
          })}
      </svg>
      <div className="adm-donut-center">
        <strong>{fmtNum(total)}</strong>
        <span>{centerLabel}</span>
      </div>
    </div>
  )
}
