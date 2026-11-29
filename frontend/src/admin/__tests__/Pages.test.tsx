import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import SubscriptionsPage from '../pages/SubscriptionsPage'
import UsersPage from '../pages/UsersPage'
import { mockFetch, PLANS, renderAdmin, urlsOf } from './helpers'

afterEach(() => vi.unstubAllGlobals())

const user = (over: Record<string, unknown>) => ({
  id: 'u-' + over.name, email: `${String(over.name).toLowerCase()}@kbtu.kz`, role: 'user', status: 'active', plan: PLANS[1],
  plan_expires_at: null, minutes_used: 412, jobs_count: 28, last_active_at: new Date().toISOString(), created_at: '2026-03-12T10:00:00Z', ...over,
})
const page = (items: unknown[], total = items.length) => ({ items, total, page: 1, size: 10, pages: Math.max(Math.ceil(total / 10), 1) })

describe('UsersPage', () => {
  function setup() {
    return mockFetch((url) => {
      if (url === '/api/admin/plans') return { body: PLANS }
      if (url.startsWith('/api/admin/users?')) {
        if (url.includes('status=blocked')) return { body: page([]) }
        return { body: page([user({ name: 'Aigerim' }), user({ name: 'Nikita', plan: PLANS[0], minutes_used: 56 })], 1248) }
      }
    })
  }

  it('renders rows from the API with usage and the total count', async () => {
    setup()
    renderAdmin(<UsersPage />, '/admin/users')
    expect(await screen.findByText('Aigerim')).toBeInTheDocument()
    expect(screen.getByText('aigerim@kbtu.kz')).toBeInTheDocument()
    expect(screen.getByText('412 / 600 min')).toBeInTheDocument()
    expect(screen.getByText('56 / 60 min')).toBeInTheDocument()
    expect(screen.getByText('1,248')).toBeInTheDocument()
    expect(screen.getByText(/Showing 1–10 of 1,248 users/)).toBeInTheDocument()
  })

  it('changing the Plan filter re-queries with plan=pro', async () => {
    const fetchMock = setup()
    renderAdmin(<UsersPage />, '/admin/users')
    await screen.findByText('Aigerim')
    await screen.findByRole('option', { name: 'Pro' })
    await userEvent.setup().selectOptions(screen.getByLabelText('Filter by plan'), 'pro')
    await waitFor(() => expect(urlsOf(fetchMock).some((u) => u.includes('plan=pro'))).toBe(true))
  })

  it('typing in the search box queries with q after a debounce', async () => {
    const fetchMock = setup()
    renderAdmin(<UsersPage />, '/admin/users')
    await screen.findByText('Aigerim')
    await userEvent.setup().type(screen.getByLabelText('Search users by name or email'), 'ai')
    await waitFor(() => expect(urlsOf(fetchMock).some((u) => u.includes('q=ai'))).toBe(true), { timeout: 2000 })
  })

  it('reads initial filters from the URL and shows the empty state', async () => {
    const fetchMock = setup()
    renderAdmin(<UsersPage />, '/admin/users?status=blocked&q=zzz')
    expect(await screen.findByText('No users found')).toBeInTheDocument()
    expect(urlsOf(fetchMock).some((u) => u.includes('status=blocked') && u.includes('q=zzz'))).toBe(true)
  })

  it('shows an error state with a retry button when the API fails', async () => {
    mockFetch((url) => (url === '/api/admin/plans' ? { body: PLANS } : { status: 500, body: { code: 'internal_error', message: 'Boom' } }))
    renderAdmin(<UsersPage />, '/admin/users')
    expect(await screen.findByRole('alert')).toHaveTextContent('Boom')
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
  })
})

describe('SubscriptionsPage', () => {
  it('"expiring" URL param becomes expiring_within_days=7 and shows the Expiring soon badge', async () => {
    const fetchMock = mockFetch((url) => {
      if (url === '/api/admin/plans') return { body: PLANS }
      if (url.startsWith('/api/admin/subscriptions?'))
        return {
          body: page([
            {
              id: 1, user_id: 'u1', user_email: 'elena@gmail.com', user_name: 'Elena Smirnova', plan: PLANS[1], status: 'active',
              started_at: '2026-05-10T00:00:00Z', expires_at: new Date(Date.now() + 3 * 86_400_000).toISOString(),
              assigned_by: 'a1', assigned_by_email: 'admin@summyai.kz', note: null,
            },
          ]),
        }
    })
    renderAdmin(<SubscriptionsPage />, '/admin/subscriptions?expiring=7')
    expect(await screen.findByText('Expiring soon')).toBeInTheDocument()
    expect(urlsOf(fetchMock).some((u) => u.includes('expiring_within_days=7'))).toBe(true)
    expect(screen.getByRole('button', { name: /Expiring in 7 days/ })).toHaveAttribute('aria-pressed', 'true')
  })

  it('shows the empty state', async () => {
    mockFetch((url) => (url === '/api/admin/plans' ? { body: PLANS } : { body: page([]) }))
    renderAdmin(<SubscriptionsPage />, '/admin/subscriptions')
    expect(await screen.findByText('No subscriptions found')).toBeInTheDocument()
    expect(screen.getByText(/Try changing filters/)).toBeInTheDocument()
  })
})
