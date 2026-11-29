import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  audioOk, installDomMocks, json, makeJob, makeResult, mockApi, ready, renderResults, segmentRows, setReadyState, useEnglish,
} from './helpers'

beforeEach(async () => {
  await useEnglish()
  installDomMocks()
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const count = () => screen.getByTestId('segment-count')
const chip = (score: number) => screen.getByRole('button', { name: new RegExp(`^Importance ${score}:`) })

describe('filtered mode', () => {
  beforeEach(() => {
    mockApi({ '/result': () => json(makeResult('filtered', 20)), '/audio': audioOk })
  })

  it('shows the summary on top, the transcript below and no baseline column', async () => {
    renderResults()
    await ready()
    const summary = screen.getByTestId('summary-filtered')
    expect(summary).toHaveTextContent('Filtered summary line one.')
    expect(summary).toHaveTextContent('Filtered summary line two.')
    expect(screen.queryByTestId('summary-baseline')).not.toBeInTheDocument()
    expect(screen.getByTestId('stats-strip')).toBeInTheDocument()
    expect(summary.compareDocumentPosition(screen.getByTestId('transcript-scroll')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(count()).toHaveTextContent('Showing 20 of 20 segments')
  })

  it('score chips narrow the list and update the announced count', async () => {
    const user = userEvent.setup()
    renderResults()
    await ready()
    await user.click(chip(4))
    expect(chip(4)).toHaveAttribute('aria-pressed', 'true')
    expect(count()).toHaveTextContent('Showing 4 of 20 segments')
    await user.click(chip(3))
    expect(count()).toHaveTextContent('Showing 8 of 20 segments')
    await user.click(chip(4)) // toggle off
    expect(count()).toHaveTextContent('Showing 4 of 20 segments')
    // every visible row carries a numeric badge with a label, never colour alone
    const rows = segmentRows()
    expect(rows).toHaveLength(4)
    for (const row of rows) expect(within(row).getByText('Key')).toBeInTheDocument()
  })

  it('"show only kept segments" hides the filtered-out ones; clear filters resets', async () => {
    const user = userEvent.setup()
    renderResults()
    await ready()
    await user.click(screen.getByRole('switch', { name: 'Show only kept segments' }))
    expect(count()).toHaveTextContent('Showing 12 of 20 segments')
    await user.click(chip(0)) // score 0 is below the threshold: nothing left
    expect(screen.getByText('No segments match the current filters.')).toBeInTheDocument()
    expect(count()).toHaveTextContent('Showing 0 of 20 segments')
    await user.click(screen.getAllByRole('button', { name: 'Clear filters' })[0])
    expect(count()).toHaveTextContent('Showing 20 of 20 segments')
    expect(screen.getByRole('switch', { name: 'Show only kept segments' })).not.toBeChecked()
  })

  it('mutes filtered-out segments and says so to screen readers', async () => {
    renderResults()
    await ready()
    const rows = segmentRows()
    const dropped = rows[0] // score 0 < threshold 2
    expect(dropped.querySelector('.res-seg--muted')).not.toBeNull()
    expect(dropped).toHaveTextContent('Filtered out')
    expect(rows[3].querySelector('.res-seg--muted')).toBeNull() // score 3
  })

  it('shows speakers as "Speaker N" and offers the score legend', async () => {
    renderResults()
    await ready()
    expect(screen.getAllByText('Speaker 1').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Speaker 2').length).toBeGreaterThan(0)
    expect(screen.queryByText('SPEAKER_00')).not.toBeInTheDocument()
    expect(screen.getByText('What do the scores mean?')).toBeInTheDocument()
  })
})

describe('baseline mode', () => {
  it('shows the baseline summary and hides score filters, switch and badges', async () => {
    mockApi({ '/result': () => json(makeResult('baseline', 12)), '/audio': audioOk })
    renderResults(makeJob({ mode: 'baseline' }))
    await ready()
    expect(screen.getByTestId('summary-baseline')).toHaveTextContent('Baseline summary covering')
    expect(screen.queryByTestId('stats-strip')).not.toBeInTheDocument()
    expect(screen.queryByRole('switch')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Importance/ })).not.toBeInTheDocument()
    expect(screen.queryByText('Noise')).not.toBeInTheDocument()
    expect(count()).toHaveTextContent('Showing 12 of 12 segments')
    expect(segmentRows()).toHaveLength(12)
  })
})

describe('compare mode (both)', () => {
  it('renders both summaries side by side with the stats strip', async () => {
    mockApi({ '/result': () => json(makeResult('both', 20)), '/audio': audioOk })
    renderResults(makeJob({ mode: 'both' }))
    await ready()
    expect(screen.getByTestId('summary-filtered')).toHaveTextContent('Filtered summary line one.')
    expect(screen.getByTestId('summary-baseline')).toHaveTextContent('Baseline summary covering')
    expect(screen.getByRole('heading', { name: 'Filtered summary' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Baseline summary' })).toBeInTheDocument()

    const strip = screen.getByTestId('stats-strip')
    // kept vs dropped: 12 of 20 kept, 8 dropped
    expect(within(screen.getByTestId('stat-segments')).getByText('12 of 20')).toBeInTheDocument()
    expect(within(strip).getByText('12 kept')).toBeInTheDocument()
    expect(within(strip).getByText('8 dropped')).toBeInTheDocument()
    expect(within(strip).getByText('60% of segments kept')).toBeInTheDocument()
    // % of transcript used and "x of y of speech"
    expect(within(screen.getByTestId('stat-duration')).getByText('60%')).toBeInTheDocument()
    // processing time per variant
    const time = screen.getByTestId('stat-time')
    expect(within(time).getByText('21.7 s')).toBeInTheDocument()
    expect(within(time).getByText('1 min 18 s')).toBeInTheDocument()
    // summary word counts per variant
    const words = screen.getByTestId('stat-words')
    expect(within(words).getByText('8 words')).toBeInTheDocument() // filtered: 8 words
    expect(within(words).getByText('14 words')).toBeInTheDocument() // baseline: 14 words
    // per-stage timings are available
    expect(within(strip).getByText('Time per stage')).toBeInTheDocument()
    // export buttons live in the page header in compare mode
    expect(screen.getByRole('button', { name: 'Export as DOCX' })).toBeInTheDocument()
  })
})

describe('audio seek', () => {
  async function setup() {
    mockApi({ '/result': () => json(makeResult('filtered', 20)), '/audio': audioOk })
    const view = renderResults()
    await ready()
    await waitFor(() => expect(view.container.querySelector('audio')).not.toBeNull())
    return { audio: view.container.querySelector('audio') as HTMLAudioElement, user: userEvent.setup() }
  }

  it('clicking a timestamp sets the audio position and starts playback', async () => {
    const { audio, user } = await setup()
    expect(audio.getAttribute('src')).toBe('https://minio.test/audio.mp3?sig=1')
    setReadyState(audio, 4)
    await user.click(screen.getAllByRole('button', { name: 'Play from 00:24' })[0])
    expect(audio.currentTime).toBe(24)
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalled()
  })

  it('a seek requested before the metadata is loaded is applied on loadedmetadata', async () => {
    const { audio, user } = await setup()
    setReadyState(audio, 0)
    await user.click(screen.getAllByRole('button', { name: 'Play from 00:16' })[0])
    expect(audio.currentTime).toBe(0)
    expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled()
    setReadyState(audio, 1)
    fireEvent.loadedMetadata(audio)
    expect(audio.currentTime).toBe(16)
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalled()
  })

  it('highlights the segment being played', async () => {
    const { audio } = await setup()
    audio.currentTime = 20 // segment idx 2 covers 16-24 s
    fireEvent.timeUpdate(audio)
    await waitFor(() => {
      const active = document.querySelector('.res-seg--active')
      expect(active).not.toBeNull()
      expect(active).toHaveTextContent('Segment text 2')
    })
  })

  it('shows the player controls', async () => {
    const { user } = await setup()
    const group = screen.getByRole('group', { name: 'Audio player' })
    await user.click(within(group).getByRole('button', { name: 'Play' }))
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalled()
    expect(within(group).getByRole('slider', { name: 'Seek in recording' })).toBeInTheDocument()
  })
})

describe('audio unavailable', () => {
  it('hides the player and renders timestamps as plain text', async () => {
    mockApi({
      '/result': () => json(makeResult('filtered', 20)),
      '/audio': () => json({ code: 'audio_unavailable', message: 'gone' }, 404),
    })
    const { container } = renderResults()
    await ready()
    await screen.findByText("Audio playback isn't available for this recording.")
    expect(container.querySelector('audio')).toBeNull()
    expect(screen.queryByRole('group', { name: 'Audio player' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Play from/ })).not.toBeInTheDocument()
    expect(screen.getAllByText('00:00 – 00:08').length).toBeGreaterThan(0)
  })
})

describe('loading, errors, copy and export', () => {
  it('shows a skeleton while loading', () => {
    mockApi({ '/result': () => new Promise<Response>(() => undefined), '/audio': audioOk })
    renderResults()
    expect(screen.getByTestId('results-loading')).toBeInTheDocument()
  })

  it('shows a translated error and recovers on retry', async () => {
    let ok = false
    mockApi({
      '/result': () => (ok ? json(makeResult('filtered', 5)) : json({ code: 'job_not_ready', message: 'x' }, 409)),
      '/audio': audioOk,
    })
    const user = userEvent.setup()
    renderResults()
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent("Couldn't load the result")
    expect(alert).toHaveTextContent('The result is not ready yet.')
    ok = true
    await user.click(within(alert).getByRole('button', { name: 'Retry' }))
    await ready()
    expect(count()).toHaveTextContent('Showing 5 of 5 segments')
  })

  it('shows a network error message', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new TypeError('offline'))))
    renderResults()
    expect(await screen.findByRole('alert')).toHaveTextContent("Can't reach the server")
  })

  it('copies the summary and confirms', async () => {
    mockApi({ '/result': () => json(makeResult('filtered', 5)), '/audio': audioOk })
    renderResults()
    await ready()
    const writeText = vi.fn(() => Promise.resolve())
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
    fireEvent.click(screen.getByRole('button', { name: 'Copy' }))
    expect(writeText).toHaveBeenCalledWith('Filtered summary line one.\nFiltered summary line two.')
    expect(await screen.findAllByText('Copied')).not.toHaveLength(0)
  })

  it('requests the export in the chosen format and shows an inline error when it fails', async () => {
    const { calls } = mockApi({
      '/result': () => json(makeResult('filtered', 5)),
      '/audio': audioOk,
      '/export': () => json({ code: 'job_not_ready', message: 'x' }, 409),
    })
    const user = userEvent.setup()
    renderResults()
    await ready()
    await user.click(screen.getByRole('button', { name: 'Export as MD' }))
    await waitFor(() => expect(calls.some((u) => u.includes('/api/jobs/job-1/export?format=md'))).toBe(true))
    expect(await screen.findByText(/Couldn't download the file/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Export as TXT' })).toBeEnabled()
  })
})

describe('long transcripts', () => {
  it('virtualises 1000+ segments and keeps filters working', async () => {
    mockApi({ '/result': () => json(makeResult('filtered', 1200)), '/audio': audioOk })
    const user = userEvent.setup()
    renderResults()
    await ready()
    expect(count()).toHaveTextContent('Showing 1200 of 1200 segments')
    const rendered = segmentRows()
    expect(rendered.length).toBeGreaterThan(0)
    expect(rendered.length).toBeLessThan(60) // only the viewport + overscan is in the DOM
    expect(rendered[0]).toHaveAttribute('aria-setsize', '1200')

    await user.click(chip(4))
    expect(count()).toHaveTextContent('Showing 240 of 1200 segments')
    const filtered = segmentRows()
    expect(filtered.length).toBeLessThan(60)
    expect(filtered[0]).toHaveAttribute('aria-setsize', '240')
    expect(filtered[0]).toHaveTextContent('4') // first visible row is a score-4 segment
  })
})
