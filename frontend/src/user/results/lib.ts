import type { Schemas } from '../../api/http'

export type Segment = Schemas['Segment']
export type ResultData = Schemas['ResultOut']
export type JobMode = ResultData['mode']

export const SCORES = [0, 1, 2, 3, 4] as const
export type Score = (typeof SCORES)[number]

// ---------------------------------------------------------------- time formatting

const pad = (n: number) => String(n).padStart(2, '0')

/** Clock time for a position in the recording: `mm:ss`, or `h:mm:ss` when `withHours` (recordings of 1 h or more). */
export function formatClock(sec: number, withHours = false): string {
  const total = Math.max(0, Math.floor(Number.isFinite(sec) ? sec : 0))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  return withHours || h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`
}

export interface DurationUnits {
  h: string
  min: string
  s: string
}

/** Human duration: `14.2 s`, `1 min 12 s`, `1 h 2 min`. Units come from i18n. */
export function formatSeconds(sec: number | null | undefined, units: DurationUnits): string {
  if (sec === null || sec === undefined || !Number.isFinite(sec)) return '—'
  if (sec < 60) return `${(Math.round(sec * 10) / 10).toFixed(1)} ${units.s}`
  const total = Math.round(sec)
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  if (h > 0) return m > 0 ? `${h} ${units.h} ${m} ${units.min}` : `${h} ${units.h}`
  return s > 0 ? `${m} ${units.min} ${s} ${units.s}` : `${m} ${units.min}`
}

// ---------------------------------------------------------------- speakers

const SPEAKER_STYLES = 6

/** "SPEAKER_00" -> 1, "SPEAKER_02" -> 3; null when the label has no trailing number. */
export function speakerNumber(speaker: string): number | null {
  const m = /(\d+)\s*$/.exec(speaker)
  return m ? Number(m[1]) + 1 : null
}

/** Stable colour class index (0..5) for a speaker label. */
export function speakerStyle(speaker: string): number {
  const n = speakerNumber(speaker)
  if (n !== null) return (n - 1) % SPEAKER_STYLES
  let h = 0
  for (const ch of speaker) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return h % SPEAKER_STYLES
}

/** Distinct speakers in order of first appearance. */
export function uniqueSpeakers(segments: readonly Segment[]): string[] {
  return [...new Set(segments.map((s) => s.speaker))]
}

// ---------------------------------------------------------------- filtering

/** Importance score of a segment, or null when it has none (baseline mode; the API may send null or omit it). */
export function scoreOf(s: Segment): Score | null {
  return s.score === null || s.score === undefined ? null : (s.score as Score)
}

export interface TranscriptFilters {
  scores: ReadonlySet<number>
  onlyKept: boolean
}

export const NO_FILTERS: TranscriptFilters = { scores: new Set(), onlyKept: false }

export function isFiltering(f: TranscriptFilters): boolean {
  return f.scores.size > 0 || f.onlyKept
}

/** Empty score set = all scores. A segment without a score never matches an active score filter. */
export function filterSegments(segments: readonly Segment[], f: TranscriptFilters): Segment[] {
  return segments.filter((s) => {
    if (f.onlyKept && !s.kept) return false
    const score = scoreOf(s)
    if (f.scores.size > 0 && (score === null || !f.scores.has(score))) return false
    return true
  })
}

/** Segments per score. `onlyKept` makes the counts match what the list would show if that chip were selected. */
export function scoreCounts(segments: readonly Segment[], onlyKept: boolean): Record<Score, number> {
  const counts: Record<Score, number> = { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0 }
  for (const s of segments) {
    const score = scoreOf(s)
    if (score === null || (onlyKept && !s.kept)) continue
    counts[score] += 1
  }
  return counts
}

export function toggleScore(scores: ReadonlySet<number>, score: number): Set<number> {
  const next = new Set(scores)
  if (next.has(score)) next.delete(score)
  else next.add(score)
  return next
}

export function hasScores(segments: readonly Segment[]): boolean {
  return segments.some((s) => scoreOf(s) !== null)
}

// ---------------------------------------------------------------- playback

/**
 * The segment being played at time `t`: last segment starting at or before `t`
 * (segments are sorted by start). Returns its `idx`, or null before the first / long after the last.
 */
export function activeSegmentIdx(segments: readonly Segment[], t: number): number | null {
  let lo = 0
  let hi = segments.length - 1
  let found = -1
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    if (segments[mid].start <= t) {
      found = mid
      lo = mid + 1
    } else {
      hi = mid - 1
    }
  }
  if (found < 0) return null
  return t <= segments[found].end + 1 ? segments[found].idx : null
}

// ---------------------------------------------------------------- stats

/** `value` as a share of `max`, clamped to 0..100, for bar widths. */
export function barPercent(value: number | null | undefined, max: number): number {
  if (!value || max <= 0) return 0
  return Math.min(100, Math.max(0, (value / max) * 100))
}

export function formatPercent(value: number): string {
  return `${Number.isInteger(value) ? value : value.toFixed(1)}%`
}
