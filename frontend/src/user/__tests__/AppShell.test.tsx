import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { makeJob, makeMe, mockFetch, renderWithProviders } from '../../test/utils'
import AppShell from '../AppShell'

afterEach(() => vi.unstubAllGlobals())

const page = { items: [makeJob(), makeJob({ id: 'j2', title: 'Podcast' })], total: 2, page: 1, size: 8, pages: 1 }

describe('AppShell', () => {
  it('lists recent recordings and shows plan usage', async () => {
    mockFetch(() => ({ body: page }))
    renderWithProviders(<AppShell><p>content</p></AppShell>, { route: '/' })
    expect(await screen.findByRole('link', { name: /marketing lecture/i })).toHaveAttribute('href', '/jobs/job-1')
    expect(screen.getByText('content')).toBeInTheDocument()
    expect(screen.getByText(/50 min left this month/i)).toBeInTheDocument()
  })

  it('shows the admin link only to admins', async () => {
    mockFetch(() => ({ body: page }))
    const { unmount } = renderWithProviders(<AppShell />, { route: '/', me: makeMe() })
    await userEvent.click(screen.getByRole('button', { name: /user menu/i }))
    expect(screen.queryByRole('menuitem', { name: /admin panel/i })).not.toBeInTheDocument()
    unmount()

    renderWithProviders(<AppShell />, { route: '/', me: makeMe({ role: 'admin', name: 'Admin' }) })
    await userEvent.click(screen.getByRole('button', { name: /user menu/i }))
    expect(screen.getByRole('menuitem', { name: /admin panel/i })).toHaveAttribute('href', '/admin')
  })

  it('logs out and goes to the landing route', async () => {
    const fetchMock = mockFetch((url) => (url === '/api/auth/logout' ? { status: 204 } : { body: page }))
    renderWithProviders(<AppShell />, { route: '/history', path: '/history' })
    await userEvent.click(screen.getByRole('button', { name: /user menu/i }))
    await userEvent.click(screen.getByRole('menuitem', { name: /log out/i }))
    expect(fetchMock.mock.calls.some(([u]) => u === '/api/auth/logout')).toBe(true)
    expect(await screen.findByTestId('elsewhere')).toBeInTheDocument()
  })
})
