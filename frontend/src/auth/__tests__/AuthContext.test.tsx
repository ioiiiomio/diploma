import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, waitFor } from '@testing-library/react'
import { useEffect } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider, useAuth } from '../AuthContext'

const ME = { id: '1', email: 'a@b.kz', name: 'Ann', role: 'user', status: 'active', plan: { code: 'free' } }

function json(body: unknown, status = 200) {
  return Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }))
}

const holder: { auth: ReturnType<typeof useAuth> | null } = { auth: null }
function Probe() {
  const auth = useAuth()
  useEffect(() => {
    holder.auth = auth
  })
  return <div data-testid="who">{auth.isLoading ? 'loading' : (auth.user?.email ?? 'anonymous')}</div>
}

function setup() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={qc}>
      <AuthProvider>
        <Probe />
      </AuthProvider>
    </QueryClientProvider>,
  )
  return qc
}

afterEach(() => vi.restoreAllMocks())

describe('AuthContext', () => {
  it('shows the signed-in user right after login without a reload (regression: qc.clear() detached the observer)', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = String(input)
      if (url.endsWith('/api/me')) return json({ code: 'not_authenticated', message: 'x' }, 401)
      if (url.endsWith('/api/auth/login')) return json(ME)
      return json({}, 404)
    })
    setup()
    await waitFor(() => expect(screen.getByTestId('who')).toHaveTextContent('anonymous'))
    await act(async () => {
      await holder.auth!.login('a@b.kz', 'pw')
    })
    // TanStack Query notifies observers asynchronously (setTimeout batching)
    await waitFor(() => expect(screen.getByTestId('who')).toHaveTextContent('a@b.kz'))
  })

  it('drops cached data of the previous user on logout and shows anonymous', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = String(input)
      if (url.endsWith('/api/me')) return json(ME)
      if (url.endsWith('/api/auth/logout')) return Promise.resolve(new Response(null, { status: 204 }))
      return json({}, 404)
    })
    const qc = setup()
    await waitFor(() => expect(screen.getByTestId('who')).toHaveTextContent('a@b.kz'))
    qc.setQueryData(['jobs'], { items: [{ id: 'secret' }] })
    await act(async () => {
      await holder.auth!.logout()
    })
    await waitFor(() => expect(screen.getByTestId('who')).toHaveTextContent('anonymous'))
    expect(qc.getQueryData(['jobs'])).toBeUndefined()
  })
})
