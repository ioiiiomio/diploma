import { useVirtualizer } from '@tanstack/react-virtual'
import { Play, X } from 'lucide-react'
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  filterSegments, formatClock, hasScores, isFiltering, NO_FILTERS, SCORES, scoreCounts, scoreOf, toggleScore, uniqueSpeakers,
  type JobMode, type Segment, type TranscriptFilters,
} from './lib'
import { ScoreBadge, SpeakerPill } from './parts'
import './results.css'

interface RowProps {
  seg: Segment
  showScore: boolean
  active: boolean
  canSeek: boolean
  withHours: boolean
  onSeek: (sec: number) => void
}

const SegmentRow = memo(function SegmentRow({ seg, showScore, active, canSeek, withHours, onSeek }: RowProps) {
  const { t } = useTranslation()
  const range = `${formatClock(seg.start, withHours)} – ${formatClock(seg.end, withHours)}`
  const dropped = showScore && !seg.kept
  const score = scoreOf(seg)
  return (
    <div className={`res-seg${dropped ? ' res-seg--muted' : ''}${active ? ' res-seg--active' : ''}`} data-segment={seg.idx}>
      {canSeek ? (
        <button
          type="button"
          className="res-time res-time--link"
          onClick={() => onSeek(seg.start)}
          aria-label={t('results.transcript.playFrom', { time: formatClock(seg.start, withHours) })}
        >
          <Play size={12} aria-hidden />
          {range}
        </button>
      ) : (
        <span className="res-time">{range}</span>
      )}
      <SpeakerPill speaker={seg.speaker} />
      <p className="res-seg__text">
        {dropped && <span className="sr-only">{t('results.transcript.droppedSr')} </span>}
        {seg.text}
      </p>
      <span className="res-seg__score">{showScore && score !== null && <ScoreBadge score={score} />}</span>
    </div>
  )
})

interface Props {
  segments: Segment[]
  mode: JobMode
  durationSec: number
  /** idx of the segment under the playback position, if any */
  activeIdx: number | null
  /** false when the audio is not available: timestamps become plain text */
  canSeek: boolean
  onSeek: (sec: number) => void
}

/** Transcript with score filters and a virtualised list (smooth with 1000+ segments). */
function Transcript({ segments, mode, durationSec, activeIdx, canSeek, onSeek }: Props) {
  const { t } = useTranslation()
  const showScores = mode !== 'baseline' && hasScores(segments)
  const [filters, setFilters] = useState<TranscriptFilters>(NO_FILTERS)
  const [follow, setFollow] = useState(false)
  const scrollRef = useRef<HTMLDivElement>(null)

  const rows = useMemo(() => filterSegments(segments, showScores ? filters : NO_FILTERS), [segments, filters, showScores])
  const counts = useMemo(() => scoreCounts(segments, filters.onlyKept), [segments, filters.onlyKept])
  const speakers = useMemo(() => uniqueSpeakers(segments), [segments])
  const withHours = durationSec >= 3600 || (segments.at(-1)?.end ?? 0) >= 3600

  // eslint-disable-next-line react-hooks/incompatible-library -- TanStack Virtual returns a stable instance
  const virt = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => 76,
    overscan: 10,
    getItemKey: (i) => rows[i]?.idx ?? i,
  })

  // back to the top whenever the filter changes
  const filterKey = `${[...filters.scores].sort().join(',')}|${filters.onlyKept}`
  useEffect(() => {
    virt.scrollToOffset(0)
  }, [filterKey, virt])

  // optional: keep the playing segment in view
  useEffect(() => {
    if (!follow || activeIdx === null) return
    const pos = rows.findIndex((r) => r.idx === activeIdx)
    if (pos >= 0) virt.scrollToIndex(pos, { align: 'center' })
  }, [follow, activeIdx, rows, virt])

  const stableSeek = useCallback((sec: number) => onSeek(sec), [onSeek])
  const clear = () => setFilters(NO_FILTERS)

  return (
    <section className="card res-transcript" aria-labelledby="res-transcript-title">
      <header className="res-transcript__head">
        <h2 id="res-transcript-title">{t('results.transcript.title')}</h2>
        <ul className="res-speakers">
          {speakers.map((s) => (
            <li key={s}><SpeakerPill speaker={s} /></li>
          ))}
        </ul>
        <p className="res-count" role="status" aria-live="polite" data-testid="segment-count">
          {t('results.transcript.showing', { shown: rows.length, count: segments.length })}
        </p>
      </header>

      <div className="res-toolbar">
        {showScores && (
          <>
            <div className="res-chips" role="group" aria-label={t('results.transcript.filtersLabel')}>
              {SCORES.map((score) => {
                const selected = filters.scores.has(score)
                return (
                  <button
                    key={score}
                    type="button"
                    className={`res-chip${selected ? ' res-chip--on' : ''}`}
                    aria-pressed={selected}
                    aria-label={t('results.transcript.chipAria', { score, label: t(`results.scores.${score}.label`), count: counts[score] })}
                    onClick={() => setFilters((f) => ({ ...f, scores: toggleScore(f.scores, score) }))}
                  >
                    <ScoreBadge score={score} />
                    <span className="res-chip__count" aria-hidden="true">{counts[score]}</span>
                  </button>
                )
              })}
            </div>
            <label className="res-switch">
              <input
                type="checkbox"
                role="switch"
                checked={filters.onlyKept}
                onChange={(e) => setFilters((f) => ({ ...f, onlyKept: e.target.checked }))}
              />
              <span className="res-switch__track" aria-hidden="true" />
              <span>{t('results.transcript.onlyKept')}</span>
            </label>
          </>
        )}
        {canSeek && (
          <button type="button" className={`res-toggle${follow ? ' res-toggle--on' : ''}`} aria-pressed={follow} onClick={() => setFollow((v) => !v)}>
            {t('results.transcript.follow')}
          </button>
        )}
        {isFiltering(filters) && showScores && (
          <button type="button" className="btn btn-sm btn-ghost" onClick={clear}>
            <X size={14} aria-hidden /> {t('results.transcript.clear')}
          </button>
        )}
      </div>

      {showScores && (
        <details className="res-legend">
          <summary>{t('results.transcript.legend')}</summary>
          <ul>
            {SCORES.map((s) => (
              <li key={s}>
                <ScoreBadge score={s} /> <span className="muted">{t(`results.scores.${s}.desc`)}</span>
              </li>
            ))}
          </ul>
        </details>
      )}

      {segments.length === 0 ? (
        <p className="empty">{t('results.transcript.empty')}</p>
      ) : rows.length === 0 ? (
        <div className="empty">
          <p>{t('results.transcript.noMatch')}</p>
          <button type="button" className="btn btn-sm" onClick={clear}>{t('results.transcript.clear')}</button>
        </div>
      ) : (
        <div ref={scrollRef} className="res-scroll" data-testid="transcript-scroll" tabIndex={0}>
          <div role="list" aria-label={t('results.transcript.listAria')} className="res-list" style={{ height: virt.getTotalSize() }}>
            {virt.getVirtualItems().map((v) => {
              const seg = rows[v.index]
              if (!seg) return null
              return (
                <div
                  key={v.key}
                  ref={virt.measureElement}
                  data-index={v.index}
                  className="res-row"
                  role="listitem"
                  aria-posinset={v.index + 1}
                  aria-setsize={rows.length}
                  aria-current={activeIdx === seg.idx ? 'true' : undefined}
                  style={{ transform: `translateY(${v.start}px)` }}
                >
                  <SegmentRow
                    seg={seg}
                    showScore={showScores}
                    active={activeIdx === seg.idx}
                    canSeek={canSeek}
                    withHours={withHours}
                    onSeek={stableSeek}
                  />
                </div>
              )
            })}
          </div>
        </div>
      )}
    </section>
  )
}

export default memo(Transcript)
