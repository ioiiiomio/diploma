import { describe, expect, it } from 'vitest'
import en from '../../../i18n/locales/results.en.json'
import kk from '../../../i18n/locales/results.kk.json'
import ru from '../../../i18n/locales/results.ru.json'
import {
  activeSegmentIdx, barPercent, filterSegments, formatClock, formatPercent, formatSeconds, hasScores, NO_FILTERS,
  scoreCounts, speakerNumber, speakerStyle, toggleScore, uniqueSpeakers,
} from '../lib'
import { makeSegments } from './helpers'

const units = { h: 'h', min: 'min', s: 's' }

describe('formatClock', () => {
  it('uses mm:ss under an hour and h:mm:ss from an hour', () => {
    expect(formatClock(0)).toBe('00:00')
    expect(formatClock(75.9)).toBe('01:15')
    expect(formatClock(3725)).toBe('1:02:05')
    expect(formatClock(75, true)).toBe('0:01:15')
  })
  it('is safe for bad input', () => {
    expect(formatClock(-5)).toBe('00:00')
    expect(formatClock(NaN)).toBe('00:00')
  })
})

describe('formatSeconds', () => {
  it('formats short, minute and hour durations', () => {
    expect(formatSeconds(14.23, units)).toBe('14.2 s')
    expect(formatSeconds(72, units)).toBe('1 min 12 s')
    expect(formatSeconds(120, units)).toBe('2 min')
    expect(formatSeconds(3720, units)).toBe('1 h 2 min')
    expect(formatSeconds(3600, units)).toBe('1 h')
  })
  it('shows a dash for missing values', () => {
    expect(formatSeconds(null, units)).toBe('—')
    expect(formatSeconds(undefined, units)).toBe('—')
  })
})

describe('speakers', () => {
  it('maps SPEAKER_00 to number 1 and keeps colours stable', () => {
    expect(speakerNumber('SPEAKER_00')).toBe(1)
    expect(speakerNumber('SPEAKER_02')).toBe(3)
    expect(speakerNumber('Moderator')).toBeNull()
    expect(speakerStyle('SPEAKER_00')).toBe(speakerStyle('SPEAKER_00'))
    expect(speakerStyle('SPEAKER_00')).not.toBe(speakerStyle('SPEAKER_01'))
    expect(speakerStyle('Moderator')).toBeGreaterThanOrEqual(0)
    expect(speakerStyle('Moderator')).toBeLessThan(6)
  })
  it('lists speakers in order of appearance', () => {
    expect(uniqueSpeakers(makeSegments(5))).toEqual(['SPEAKER_00', 'SPEAKER_01'])
  })
})

describe('filtering', () => {
  const segs = makeSegments(20) // 4 of each score, kept = score >= 2

  it('returns everything without filters', () => {
    expect(filterSegments(segs, NO_FILTERS)).toHaveLength(20)
  })
  it('filters by one or several scores', () => {
    expect(filterSegments(segs, { scores: new Set([4]), onlyKept: false })).toHaveLength(4)
    expect(filterSegments(segs, { scores: new Set([3, 4]), onlyKept: false })).toHaveLength(8)
  })
  it('only-kept drops segments below the threshold', () => {
    expect(filterSegments(segs, { scores: new Set(), onlyKept: true })).toHaveLength(12)
    expect(filterSegments(segs, { scores: new Set([0, 4]), onlyKept: true })).toHaveLength(4)
  })
  it('unscored segments never match an active score filter', () => {
    const baseline = makeSegments(5, false)
    expect(hasScores(baseline)).toBe(false)
    expect(filterSegments(baseline, { scores: new Set([2]), onlyKept: false })).toHaveLength(0)
  })
  it('treats a missing score like null', () => {
    const s = { ...makeSegments(1)[0] }
    delete (s as { score?: number | null }).score
    expect(hasScores([s])).toBe(false)
  })
  it('counts per score, optionally only kept', () => {
    expect(scoreCounts(segs, false)).toEqual({ 0: 4, 1: 4, 2: 4, 3: 4, 4: 4 })
    expect(scoreCounts(segs, true)).toEqual({ 0: 0, 1: 0, 2: 4, 3: 4, 4: 4 })
  })
  it('toggleScore adds and removes without mutating', () => {
    const a = new Set<number>([1])
    const b = toggleScore(a, 2)
    expect([...b].sort()).toEqual([1, 2])
    expect([...a]).toEqual([1])
    expect([...toggleScore(b, 1)]).toEqual([2])
  })
})

describe('activeSegmentIdx', () => {
  const segs = makeSegments(10)
  it('finds the segment under the playhead', () => {
    expect(activeSegmentIdx(segs, 0)).toBe(0)
    expect(activeSegmentIdx(segs, 7.9)).toBe(0)
    expect(activeSegmentIdx(segs, 8)).toBe(1)
    expect(activeSegmentIdx(segs, 79.5)).toBe(9)
  })
  it('returns null before the start, long after the end and for empty lists', () => {
    expect(activeSegmentIdx(segs, -1)).toBeNull()
    expect(activeSegmentIdx(segs, 500)).toBeNull()
    expect(activeSegmentIdx([], 5)).toBeNull()
  })
})

describe('stats helpers', () => {
  it('barPercent clamps and handles empties', () => {
    expect(barPercent(50, 200)).toBe(25)
    expect(barPercent(300, 200)).toBe(100)
    expect(barPercent(null, 200)).toBe(0)
    expect(barPercent(5, 0)).toBe(0)
  })
  it('formatPercent drops a trailing .0', () => {
    expect(formatPercent(60)).toBe('60%')
    expect(formatPercent(34.72)).toBe('34.7%')
  })
})

describe('results locale files', () => {
  // plural suffixes differ per language (ru has few/many); compare the base keys
  const flat = (o: Record<string, unknown>, prefix = ''): string[] =>
    Object.entries(o).flatMap(([k, v]) =>
      typeof v === 'object' && v !== null ? flat(v as Record<string, unknown>, `${prefix}${k}.`) : [`${prefix}${k}`.replace(/_(zero|one|two|few|many|other)$/, '')],
    )
  const keys = (o: Record<string, unknown>) => [...new Set(flat(o))].sort()

  it('ru and kk have exactly the same keys as en', () => {
    expect(keys(ru)).toEqual(keys(en))
    expect(keys(kk)).toEqual(keys(en))
  })
  it('translations are not copies of English', () => {
    expect(ru.summary.title).not.toBe(en.summary.title)
    expect(kk.summary.title).not.toBe(en.summary.title)
    expect(ru.transcript.title).not.toBe(en.transcript.title)
  })
})
