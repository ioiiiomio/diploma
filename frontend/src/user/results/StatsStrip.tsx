import { useTranslation } from 'react-i18next'
import type { Schemas } from '../../api/http'
import { barPercent, formatPercent, formatSeconds, type DurationUnits, type JobMode } from './lib'
import './results.css'

type Stats = Schemas['ResultStats']

function Tile({ title, children, testId }: { title: string; children: React.ReactNode; testId?: string }) {
  return (
    <div className="res-tile" data-testid={testId}>
      <h4 className="res-tile__title">{title}</h4>
      {children}
    </div>
  )
}

/** One labelled horizontal bar: label, bar scaled against `max`, formatted value. */
function BarRow({ label, value, max, text, tone }: { label: string; value: number | null | undefined; max: number; text: string; tone: 'filtered' | 'baseline' }) {
  return (
    <div className="res-barrow">
      <span className="res-barrow__label">{label}</span>
      <span className="res-minibar" aria-hidden="true">
        <span className={`res-minibar__fill res-minibar__fill--${tone}`} style={{ width: `${barPercent(value, max)}%` }} />
      </span>
      <strong className="res-barrow__value">{text}</strong>
    </div>
  )
}

/**
 * Comparison stats (B9): segments kept vs dropped, % of transcript used, processing time and summary word counts
 * per variant, plus per-stage timings. Plain CSS bars, every number is also printed as text.
 */
export function StatsStrip({ stats, mode }: { stats: Stats; mode: JobMode }) {
  const { t } = useTranslation()
  const units: DurationUnits = { h: t('results.units.h'), min: t('results.units.min'), s: t('results.units.s') }
  const showFiltered = mode !== 'baseline'
  const showBaseline = mode !== 'filtered'

  const times = {
    filtered: showFiltered ? stats.processing_sec.filtered : null,
    baseline: showBaseline ? stats.processing_sec.baseline : null,
  }
  const maxTime = Math.max(times.filtered ?? 0, times.baseline ?? 0)
  const words = {
    filtered: showFiltered ? stats.summary_words.filtered : null,
    baseline: showBaseline ? stats.summary_words.baseline : null,
  }
  const maxWords = Math.max(words.filtered ?? 0, words.baseline ?? 0)
  const keptPct = stats.segments_total ? (stats.segments_kept / stats.segments_total) * 100 : 0
  const stageEntries = Object.entries(stats.timings_sec)
  const maxStage = Math.max(0, ...stageEntries.map(([, v]) => v))
  const wordsText = (n: number | null | undefined) => (n === null || n === undefined ? '—' : t('results.stats.words', { count: n }))

  return (
    <section className="card res-stats" aria-labelledby="res-stats-title" data-testid="stats-strip">
      <h3 id="res-stats-title">{t('results.stats.title')}</h3>
      <div className="res-stats__grid">
        <Tile title={t('results.stats.segments')} testId="stat-segments">
          <p className="res-tile__big">{t('results.stats.segmentsValue', { kept: stats.segments_kept, total: stats.segments_total })}</p>
          <div
            className="res-bar"
            role="img"
            aria-label={t('results.stats.barAria', { kept: stats.segments_kept, dropped: stats.segments_dropped })}
          >
            <span className="res-bar__kept" style={{ width: `${keptPct}%` }} />
          </div>
          <ul className="res-tile__legend">
            <li><span className="res-dot res-dot--kept" aria-hidden="true" />{stats.segments_kept} {t('results.stats.kept')}</li>
            <li><span className="res-dot res-dot--dropped" aria-hidden="true" />{stats.segments_dropped} {t('results.stats.dropped')}</li>
          </ul>
          <p className="muted res-tile__sub">{t('results.stats.segmentsPct', { pct: formatPercent(stats.kept_pct_segments) })}</p>
        </Tile>

        <Tile title={t('results.stats.transcriptUsed')} testId="stat-duration">
          <p className="res-tile__big">{formatPercent(stats.kept_pct_duration)}</p>
          <div className="res-bar" role="img" aria-label={formatPercent(stats.kept_pct_duration)}>
            <span className="res-bar__kept" style={{ width: `${Math.min(100, stats.kept_pct_duration)}%` }} />
          </div>
          <p className="muted res-tile__sub">
            {t('results.stats.durationDetail', {
              kept: formatSeconds(stats.duration_kept_sec, units),
              total: formatSeconds(stats.duration_total_sec, units),
            })}
          </p>
        </Tile>

        <Tile title={t('results.stats.time')} testId="stat-time">
          {showFiltered && (
            <BarRow label={t('results.stats.variantFiltered')} tone="filtered" value={times.filtered} max={maxTime} text={formatSeconds(times.filtered, units)} />
          )}
          {showBaseline && (
            <BarRow label={t('results.stats.variantBaseline')} tone="baseline" value={times.baseline} max={maxTime} text={formatSeconds(times.baseline, units)} />
          )}
        </Tile>

        <Tile title={t('results.stats.words')} testId="stat-words">
          {showFiltered && (
            <BarRow label={t('results.stats.variantFiltered')} tone="filtered" value={words.filtered} max={maxWords} text={wordsText(words.filtered)} />
          )}
          {showBaseline && (
            <BarRow label={t('results.stats.variantBaseline')} tone="baseline" value={words.baseline} max={maxWords} text={wordsText(words.baseline)} />
          )}
        </Tile>
      </div>

      {stageEntries.length > 0 && (
        <details className="res-stages">
          <summary>{t('results.stats.stages')}</summary>
          <div className="res-stages__list">
            {stageEntries.map(([stage, sec]) => (
              <BarRow
                key={stage}
                label={t(`results.stages.${stage}`, { defaultValue: stage })}
                tone={stage.endsWith('baseline') ? 'baseline' : 'filtered'}
                value={sec}
                max={maxStage}
                text={formatSeconds(sec, units)}
              />
            ))}
          </div>
        </details>
      )}
    </section>
  )
}
