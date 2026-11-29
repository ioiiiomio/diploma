import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { makeJob, makeMe, mockFetch, renderWithProviders } from '../../test/utils'
import HistoryPage from '../HistoryPage'

afterEach(() => vi.unstubAllGlobals())

const page = (items: ReturnType<typeof makeJob>[], total = items.length) => ({ items, total, page: 1, size: 10, pages: Math.ceil(total / 10) || 1 })
const render = (route = '/history') => renderWithProviders(<HistoryPage />, { route, path: '/history', me: makeMe() })

describe('HistoryPage', () => {
  it('lists jobs with title, language, mode and a status that has text, not just colour', async () => {
    mockFetch((url) => (url.startsWith('/api/jobs?') ? { body: page([makeJob(), makeJob({ id: 'j2', title: 'Interview', status: 'failed', lang: 'ru', mode: 'both' })]) } : undefined))
    render()
    const rows = await screen.findAllByRole('row')
    expect(rows).toHaveLength(3) // header + 2
    expect(within(rows[1]).getByText('Marketing lecture')).toBeInTheDocument()
    expect(within(rows[1]).getByText('Done')).toBeInTheDocument()
    expect(within(rows[2]).getByText('Failed')).toBeInTheDocument()
    expect(within(rows[2]).getByText('RU')).toBeInTheDocument()
    expect(screen.getByText(/showing 1–2 of 2/i)).toBeInTheDocument()
  })

  it('shows the empty state with an upload link', async () => {
    mockFetch(() => ({ body: page([]) }))
    render()
    expect(await screen.findByText(/no recordings yet/i)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /upload audio/i })).toHaveAttribute('href', '/')
  })

  it('sends debounced search and filters to the API', async () => {
    const fetchMock = mockFetch(() => ({ body: page([makeJob()]) }))
    render()
    await screen.findByText('Marketing lecture')
    await userEvent.type(screen.getByRole('searchbox'), 'lect')
    await userEvent.selectOptions(screen.getByRole('combobox', { name: /status/i }), 'done')
    await waitFor(() => {
      const urls = fetchMock.mock.calls.map(([u]) => String(u))
      expect(urls.some((u) => u.includes('q=lect') && u.includes('status=done'))).toBe(true)
    })
  })

  it('shows an error state with retry when the API is unreachable', async () => {
    mockFetch(() => ({ status: 500, body: { code: 'internal_error', message: 'boom' } }))
    render()
    expect(await screen.findByText(/could not load your history/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /retry/i })).toBeInTheDocument()
  })

  it('deletes a job only after confirmation', async () => {
    let items = [makeJob()]
    const fetchMock = mockFetch((url, init) => {
      if (init.method === 'DELETE') {
        items = []
        return { status: 204 }
      }
      return url.startsWith('/api/jobs?') ? { body: page(items) } : undefined
    })
    render()
    await userEvent.click(await screen.findByRole('button', { name: /delete: marketing lecture/i }))
    expect(screen.getByRole('alertdialog')).toHaveTextContent(/delete “marketing lecture”\?/i)
    expect(fetchMock.mock.calls.some(([, i]) => (i as RequestInit)?.method === 'DELETE')).toBe(false)
    await userEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: /^delete$/i }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
    expect(await screen.findByText(/no recordings yet/i)).toBeInTheDocument()
  })
})
