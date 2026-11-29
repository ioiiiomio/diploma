import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import { vi } from 'vitest'
import type { Schemas } from '../../../api/http'
import i18n from '../../../i18n'
import type { ResultData, Segment } from '../lib'
import ResultsView from '../ResultsView'

export const ROW_HEIGHT = 76
export type JobFixture = Schemas['JobOut']

export function makeJob(over: Partial<JobFixture> = {}): JobFixture {
  return {
    id: 'job-1', title: 'Marketing lecture', lang: 'en', mode: 'filtered', threshold: 2, status: 'done', progress: 100,
    error: null, duration_sec: 160, created_at: '2026-11-26T10:00:00Z', started_at: null, finished_at: null, ...over,
  }
}

/** n segments of 8 s each; scores cycle 0..4 (so n/5 of each); kept = score >= 2. */
export function makeSegments(n: number, scoring = true): Segment[] {
  return Array.from({ length: n }, (_, i) => {
    const score = scoring ? i % 5 : null
    return {
      idx: i, speaker: `SPEAKER_0${i % 2}`, start: i * 8, end: i * 8 + 8, text: `Segment text ${i}`,
      score, kept: scoring ? (score as number) >= 2 : true,
    }
  })
}

export function makeResult(mode: ResultData['mode'], n = 20): ResultData {
  const segments = makeSegments(n, mode !== 'baseline')
  const kept = segments.filter((s) => s.kept).length
  const total = segments.length
  const filtered = mode === 'baseline' ? null : 'Filtered summary line one.\nFiltered summary line two.'
  const baseline = mode === 'filtered' ? null : 'Baseline summary covering the whole transcript in more words than the filtered one does.'
  return {
    job_id: 'job-1', title: 'Marketing lecture', mode, threshold: 2, language: 'en', duration_sec: n * 8, segments,
    summaries: { filtered, baseline },
    timings_sec: { transcribing: 6, scoring: 1.5, summarizing_filtered: 14.2, summarizing_baseline: 72 },
    stats: {
      segments_total: total, segments_kept: kept, segments_dropped: total - kept,
      kept_pct_segments: Math.round((kept / total) * 1000) / 10, duration_total_sec: total * 8, duration_kept_sec: kept * 8,
      kept_pct_duration: Math.round((kept / total) * 1000) / 10,
      summary_words: { filtered: filtered ? filtered.split(/\s+/).length : null, baseline: baseline ? baseline.split(/\s+/).length : null },
      timings_sec: { transcribing: 6, scoring: 1.5, summarizing_filtered: 14.2, summarizing_baseline: 72 },
      processing_sec: { filtered: mode === 'baseline' ? null : 21.7, baseline: mode === 'filtered' ? null : 78 },
    },
  }
}

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

type Handler = () => Response | Promise<Response>

/** Route-based fetch mock: the first key contained in the URL wins; unmatched URLs answer 404. */
export function mockApi(handlers: Record<string, Handler>) {
  const calls: string[] = []
  const fn = vi.fn(async (input: RequestInfo | URL) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    calls.push(url)
    for (const [key, handler] of Object.entries(handlers)) if (url.includes(key)) return handler()
    return json({ code: 'not_found', message: 'nope' }, 404)
  })
  vi.stubGlobal('fetch', fn)
  return { calls, fn }
}

export const audioOk = () => json({ url: 'https://minio.test/audio.mp3?sig=1', expires_in: 3600 })

/** jsdom has no layout and no media: give the virtualizer a viewport and stub playback. */
export function installDomMocks() {
  // virtual-core reads the viewport from clientWidth/clientHeight and row sizes from offsetHeight
  const isViewport = (el: HTMLElement) => el.dataset.testid === 'transcript-scroll'
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(function (this: HTMLElement) {
    return isViewport(this) ? 600 : 0
  })
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1000)
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
    return isViewport(this) ? 600 : ROW_HEIGHT
  })
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(1000)
  HTMLMediaElement.prototype.play = vi.fn(() => Promise.resolve())
  HTMLMediaElement.prototype.pause = vi.fn()
  HTMLMediaElement.prototype.load = vi.fn()
}

export async function useEnglish() {
  await i18n.changeLanguage('en')
}

export function renderResults(job: JobFixture = makeJob()) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })
  return render(
    <QueryClientProvider client={client}>
      <ResultsView job={job} />
    </QueryClientProvider>,
  )
}

/** Define a read-only readyState on one media element (jsdom always reports 0). */
export function setReadyState(el: HTMLMediaElement, value: number) {
  Object.defineProperty(el, 'readyState', { configurable: true, get: () => value })
}

/** The transcript's <ul role=list> (not the speaker/legend/meta lists, which also contain <li>). */
export const segmentList = () => screen.getByRole('list', { name: 'Transcript segments' })
export const segmentRows = () => within(segmentList()).queryAllByRole('listitem')

/** Wait until the result is shown AND the virtualizer has rendered its first rows. */
export async function ready() {
  await screen.findByTestId('segment-count')
  await waitFor(() => expect(segmentRows().length).toBeGreaterThan(0))
}
