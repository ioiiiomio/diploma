/* eslint-disable react-refresh/only-export-components -- test helpers, not a component module */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render } from '@testing-library/react'
import type { ReactElement } from 'react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { vi } from 'vitest'
import type { Schemas } from '../api/http'
import { AuthProvider, ME_KEY, type Me } from '../auth/AuthContext'
import i18n from '../i18n'

export const FREE_PLAN: Schemas['PlanOut'] = {
  id: 1, code: 'free', name: 'Free', monthly_minutes: 60, max_file_minutes: 30, compare_mode_allowed: false, price: '0.00',
}
export const PRO_PLAN: Schemas['PlanOut'] = {
  id: 2, code: 'pro', name: 'Pro', monthly_minutes: 600, max_file_minutes: 120, compare_mode_allowed: true, price: '9.99',
}

export function makeMe(over: Partial<Me> = {}): Me {
  return {
    id: '00000000-0000-0000-0000-000000000001', email: 'demo.free@summyai.kz', name: 'Demo Free', role: 'user', status: 'active',
    created_at: '2026-11-01T10:00:00Z', last_login_at: '2026-11-28T10:00:00Z', plan: FREE_PLAN, minutes_used: 10, minutes_left: 50,
    expires_at: null, ...over,
  }
}

export function makeJob(over: Partial<Schemas['JobOut']> = {}): Schemas['JobOut'] {
  return {
    id: 'job-1', title: 'Marketing lecture', lang: 'en', mode: 'filtered', threshold: 2, status: 'done', progress: 100, error: null,
    duration_sec: 2900, created_at: '2026-11-28T10:00:00Z', started_at: '2026-11-28T10:00:05Z', finished_at: '2026-11-28T10:01:00Z', ...over,
  }
}

function LocationProbe() {
  const loc = useLocation()
  return <div data-testid="location">{loc.pathname + loc.search}</div>
}

interface Options {
  route?: string
  /** path pattern the element is mounted at (default: the same as `route` without query) */
  path?: string
  me?: Me | null
  /** router location state, e.g. { from: '/history' } */
  state?: unknown
}

/** Renders with QueryClient + MemoryRouter + i18n (English) + the real AuthProvider seeded with `me` (null = signed out). */
export function renderWithProviders(ui: ReactElement, { route = '/', path, me = makeMe(), state }: Options = {}) {
  void i18n.changeLanguage('en')
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })
  qc.setQueryData(ME_KEY, me) // fresh data => AuthProvider doesn't fetch /api/me
  const result = render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[{ pathname: route.split('?')[0], search: route.includes('?') ? '?' + route.split('?')[1] : '', state }]}>
        <AuthProvider>
          <Routes>
            <Route path={path ?? route.split('?')[0]} element={ui} />
            <Route path="*" element={<div data-testid="elsewhere" />} />
          </Routes>
          <LocationProbe />
        </AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return { ...result, qc }
}

type Handler = (url: string, init: RequestInit) => { status?: number; body?: unknown } | undefined

/** Replaces global fetch. The handler returns {status, body} for a request; unknown requests answer 404. */
export function mockFetch(handler: Handler) {
  const fn = vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.pathname + input.search : input.url
    const out = handler(url, init) ?? { status: 404, body: { code: 'not_found', message: 'nope' } }
    const status = out.status ?? 200
    return new Response(status === 204 ? null : JSON.stringify(out.body ?? {}), {
      status, headers: { 'Content-Type': 'application/json' },
    })
  })
  vi.stubGlobal('fetch', fn)
  return fn
}
