import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { makeJob, makeMe, mockFetch, renderWithProviders } from '../../test/utils'
import JobPage from '../JobPage'
import { stepStates } from '../steps'

afterEach(() => vi.unstubAllGlobals())

const render = () => renderWithProviders(<JobPage />, { route: '/jobs/job-1', path: '/jobs/:id', me: makeMe() })

describe('stepStates', () => {
  it('marks upload done and the current stage active', () => {
    expect(stepStates({ status: 'scoring', mode: 'filtered' })).toEqual({
      upload: 'done', transcribing: 'done', scoring: 'active', summarizing: 'pending',
    })
  })
  it('skips scoring in baseline mode', () => {
    expect(stepStates({ status: 'summarizing', mode: 'baseline' })).toMatchObject({ scoring: 'skipped', summarizing: 'active', transcribing: 'done' })
  })
  it('keeps everything after upload waiting while queued', () => {
    expect(stepStates({ status: 'queued', mode: 'both' })).toEqual({ upload: 'done', transcribing: 'pending', scoring: 'pending', summarizing: 'pending' })
  })
})

describe('JobPage', () => {
  it('shows the processing stepper with progress for a running job', async () => {
    mockFetch((url) => (url === '/api/jobs/job-1' ? { body: makeJob({ status: 'scoring', progress: 64 }) } : undefined))
    render()
    expect(await screen.findByRole('progressbar', { name: /progress/i })).toHaveAttribute('aria-valuenow', '64')
    const current = screen.getByRole('listitem', { current: 'step' })
    expect(current).toHaveTextContent(/scoring importance/i)
  })

  it('shows the error of a failed job and retries it', async () => {
    let status: 'failed' | 'queued' = 'failed'
    const fetchMock = mockFetch((url, init) => {
      if (url === '/api/jobs/job-1/retry' && init.method === 'POST') {
        status = 'queued'
        return { status: 202, body: makeJob({ status: 'queued', progress: 0 }) }
      }
      if (url === '/api/jobs/job-1') return { body: makeJob({ status, error: 'Processing failed at the scoring stage: simulated failure' }) }
      return undefined
    })
    render()
    expect(await screen.findByText(/simulated failure/i)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /retry/i }))
    await waitFor(() => expect(screen.getByText(/waiting in the queue/i)).toBeInTheDocument())
    expect(fetchMock.mock.calls.some(([u]) => String(u).endsWith('/retry'))).toBe(true)
  })

  it('shows a friendly state when the job does not exist', async () => {
    mockFetch(() => ({ status: 404, body: { code: 'job_not_found', message: 'Job not found.' } }))
    render()
    expect(await screen.findByText(/recording not found/i)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /back to home/i })).toHaveAttribute('href', '/')
  })

  it('deletes after confirmation and goes to history', async () => {
    const fetchMock = mockFetch((url, init) => {
      if (url === '/api/jobs/job-1' && init.method === 'DELETE') return { status: 204 }
      if (url === '/api/jobs/job-1') return { body: makeJob({ status: 'failed', error: 'x' }) }
      return undefined
    })
    render()
    await userEvent.click(await screen.findByRole('button', { name: /^delete$/i }))
    expect(screen.getByRole('alertdialog')).toBeInTheDocument()
    await userEvent.click(screen.getAllByRole('button', { name: /^delete$/i }).at(-1)!)
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/history'))
    expect(fetchMock.mock.calls.some(([, i]) => (i as RequestInit | undefined)?.method === 'DELETE')).toBe(true)
  })
})
