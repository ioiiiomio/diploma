import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { makeMe, mockFetch, renderWithProviders } from '../../test/utils'
import { LoginPage, RegisterPage } from '../AuthPages'

afterEach(() => vi.unstubAllGlobals())

describe('LoginPage', () => {
  it('validates empty fields without calling the API', async () => {
    const fetchMock = mockFetch(() => undefined)
    renderWithProviders(<LoginPage />, { route: '/login', me: null })
    await userEvent.click(screen.getByRole('button', { name: /^log in$/i }))
    expect(screen.getByText(/valid email/i)).toBeInTheDocument()
    expect(screen.getByText(/enter your password/i)).toBeInTheDocument()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('logs in and goes home', async () => {
    const fetchMock = mockFetch((url) => (url === '/api/auth/login' ? { body: makeMe() } : undefined))
    renderWithProviders(<LoginPage />, { route: '/login', me: null })
    await userEvent.type(screen.getByLabelText(/^email/i), 'demo.free@summyai.kz')
    await userEvent.type(screen.getByLabelText(/^password/i), 'Demo12345!')
    await userEvent.click(screen.getByRole('button', { name: /^log in$/i }))
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent(/^\/$/))
    const [, init] = fetchMock.mock.calls[0]
    expect(init?.method).toBe('POST')
    expect(JSON.parse(String(init?.body))).toEqual({ email: 'demo.free@summyai.kz', password: 'Demo12345!' })
  })

  it('shows the translated server error', async () => {
    mockFetch(() => ({ status: 401, body: { code: 'invalid_credentials', message: 'Wrong email or password.' } }))
    renderWithProviders(<LoginPage />, { route: '/login', me: null })
    await userEvent.type(screen.getByLabelText(/^email/i), 'a@b.co')
    await userEvent.type(screen.getByLabelText(/^password/i), 'nope')
    await userEvent.click(screen.getByRole('button', { name: /^log in$/i }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Wrong email or password.')
  })

  it('toggles password visibility', async () => {
    renderWithProviders(<LoginPage />, { route: '/login', me: null })
    const input = screen.getByLabelText(/^password/i)
    expect(input).toHaveAttribute('type', 'password')
    await userEvent.click(screen.getByRole('button', { name: /show password/i }))
    expect(input).toHaveAttribute('type', 'text')
  })

  it('redirects to the page the user came from', async () => {
    mockFetch((url) => (url === '/api/auth/login' ? { body: makeMe() } : undefined))
    renderWithProviders(<LoginPage />, { route: '/login', me: null, state: { from: '/history?status=done' } })
    await userEvent.type(screen.getByLabelText(/^email/i), 'demo.free@summyai.kz')
    await userEvent.type(screen.getByLabelText(/^password/i), 'Demo12345!')
    await userEvent.click(screen.getByRole('button', { name: /^log in$/i }))
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/history'))
  })
})

describe('RegisterPage', () => {
  it('requires a name and a password of at least 8 characters', async () => {
    const fetchMock = mockFetch(() => undefined)
    renderWithProviders(<RegisterPage />, { route: '/register', me: null })
    await userEvent.type(screen.getByLabelText(/^email/i), 'new@user.kz')
    await userEvent.type(screen.getByLabelText(/^password/i), 'short')
    await userEvent.click(screen.getByRole('button', { name: /create account/i }))
    expect(screen.getByText(/enter your name/i)).toBeInTheDocument()
    expect(screen.getByText(/at least 8 characters\./i)).toBeInTheDocument()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('registers and shows server errors such as an existing email', async () => {
    mockFetch(() => ({ status: 409, body: { code: 'email_taken', message: 'x' } }))
    renderWithProviders(<RegisterPage />, { route: '/register', me: null })
    await userEvent.type(screen.getByLabelText(/full name/i), 'New User')
    await userEvent.type(screen.getByLabelText(/^email/i), 'new@user.kz')
    await userEvent.type(screen.getByLabelText(/^password/i), 'LongEnough1')
    await userEvent.click(screen.getByRole('button', { name: /create account/i }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/already exists/i)
  })
})
