import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render } from '@testing-library/react'
import type { ReactElement } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { vi } from 'vitest'

export const PLANS = [
  { id: 1, code: 'free', name: 'Free', monthly_minutes: 60, max_file_minutes: 30, compare_mode_allowed: false, price: '0.00' },
  { id: 2, code: 'pro', name: 'Pro', monthly_minutes: 600, max_file_minutes: 120, compare_mode_allowed: true, price: '9.99' },
]

type Reply = { status?: number; body?: unknown } | undefined

/** Replace global fetch. The handler gets (url, init) and returns { status?, body } (404 JSON error when it returns nothing). */
export function mockFetch(handler: (url: string, init: RequestInit) => Reply) {
  const fn = vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = typeof input === 'string' ? input : input.toString()
    const reply = handler(url, init) ?? { status: 404, body: { code: 'not_found', message: `no mock for ${url}` } }
    return new Response(JSON.stringify(reply.body ?? null), {
      status: reply.status ?? 200,
      headers: { 'Content-Type': 'application/json' },
    })
  })
  vi.stubGlobal('fetch', fn)
  return fn
}

export const urlsOf = (fn: ReturnType<typeof mockFetch>): string[] => fn.mock.calls.map((c) => String(c[0]))

export function renderAdmin(ui: ReactElement, route = '/') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[route]}>{ui}</MemoryRouter>
    </QueryClientProvider>,
  )
}
