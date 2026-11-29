import { useState } from 'react'
import { niceAxis } from '../utils'

export interface BarDatum {
  /** ISO date YYYY-MM-DD */
  date: string
  count: number
}

const W = 760
const H = 240
const PAD = { l: 40, r: 8, t: 12, b: 30 }

const label = (iso: string, long = false) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(long ? { year: 'numeric' } : {}) })

/** Plain-SVG bar chart: y axis ticks, sparse x labels, hover/focus tooltip, last bar highlighted. */
export function BarChart({ data, unit = 'jobs' }: { data: BarDatum[]; unit?: string }) {
  const [hover, setHover] = useState<number | null>(null)
  const n = Math.max(data.length, 1)
  const { step, top } = niceAxis(Math.max(0, ...data.map((d) => d.count)))
  const innerW = W - PAD.l - PAD.r
  const innerH = H - PAD.t - PAD.b
  const slot = innerW / n
  const barW = slot * 0.62
  const y = (v: number) => PAD.t + innerH - (v / top) * innerH
  const every = Math.ceil(n / 8)
  const total = data.reduce((s, d) => s + d.count, 0)
  const active = hover != null ? data[hover] : null

  return (
    <div className="adm-chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Bar chart: ${total} ${unit} over ${data.length} days`}>
        {[0, 1, 2, 3, 4].map((i) => (
          <g key={i}>
            <line x1={PAD.l} x2={W - PAD.r} y1={y(i * step)} y2={y(i * step)} className="adm-grid" />
            <text x={PAD.l - 8} y={y(i * step) + 4} textAnchor="end" className="adm-axis">{i * step}</text>
          </g>
        ))}
        {data.map((d, i) => {
          const cx = PAD.l + slot * (i + 0.5)
          const isLast = i === data.length - 1
          const h = Math.max(innerH - (y(d.count) - PAD.t), d.count > 0 ? 2 : 0)
          return (
            <g key={d.date}>
              <rect
                x={cx - barW / 2} y={PAD.t + innerH - h} width={barW} height={h} rx={3}
                className={`adm-bar${isLast ? ' is-last' : ''}${hover === i ? ' is-hover' : ''}`}
              />
              {i % every === 0 && (
                <text x={cx} y={H - 8} textAnchor="middle" className="adm-axis">{label(d.date)}</text>
              )}
              {/* full-height hit area: pointer + keyboard */}
              <rect
                x={cx - slot / 2} y={PAD.t} width={slot} height={innerH} fill="transparent" tabIndex={0}
                aria-label={`${label(d.date, true)}: ${d.count} ${unit}`}
                onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}
                onFocus={() => setHover(i)} onBlur={() => setHover(null)}
              />
            </g>
          )
        })}
      </svg>
      {active && hover != null && (
        <div
          className="adm-tooltip" role="status"
          style={{ left: `${((PAD.l + slot * (hover + 0.5)) / W) * 100}%`, top: `${(y(active.count) / H) * 100}%` }}
        >
          <strong>{active.count} {unit}</strong>
          <span>{label(active.date, true)}</span>
        </div>
      )}
    </div>
  )
}
