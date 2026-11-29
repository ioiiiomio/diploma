import { fireEvent, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ChangePlanModal } from '../components/ChangePlanModal'
import { mockFetch, PLANS, renderAdmin } from './helpers'

const USER = { id: 'u1', name: 'Aruzhan Sapar', email: 'aruzhan.sapar@kbtu.kz' }

afterEach(() => vi.unstubAllGlobals())

function setup(handlerForPost?: (init: RequestInit) => { status?: number; body?: unknown }) {
  const fetchMock = mockFetch((url, init) => {
    if (url === '/api/admin/plans') return { body: PLANS }
    if (url === '/api/admin/users/u1/subscription' && init.method === 'POST')
      return handlerForPost ? handlerForPost(init) : { status: 201, body: { id: 5 } }
  })
  const onClose = vi.fn()
  renderAdmin(<ChangePlanModal user={USER} initialPlan="free" onClose={onClose} />)
  return { fetchMock, onClose }
}

const postBody = (fetchMock: ReturnType<typeof mockFetch>) => {
  const call = fetchMock.mock.calls.find((c) => String(c[0]).endsWith('/subscription'))!
  return JSON.parse(String((call[1] as RequestInit).body))
}

describe('ChangePlanModal', () => {
  it('lists the plans with their monthly minutes and is an accessible dialog', async () => {
    setup()
    expect(screen.getByRole('dialog', { name: 'Change plan' })).toHaveAttribute('aria-modal', 'true')
    expect(await screen.findByRole('radio', { name: /Pro/ })).toBeInTheDocument()
    expect(screen.getByText('Up to 600 minutes / month')).toBeInTheDocument()
    expect(screen.getByText('Up to 60 minutes / month')).toBeInTheDocument()
  })

  it('submits the chosen plan, expiry date and note, then closes', async () => {
    const user = userEvent.setup()
    const { fetchMock, onClose } = setup()
    await user.click(await screen.findByRole('radio', { name: /Pro/ }))
    fireEvent.change(screen.getByLabelText('Expiry date'), { target: { value: '2099-12-31' } })
    await user.type(screen.getByLabelText(/Note/), 'student project')
    await user.click(screen.getByRole('button', { name: 'Confirm' }))

    await waitFor(() => expect(onClose).toHaveBeenCalled())
    const body = postBody(fetchMock)
    expect(body.plan).toBe('pro')
    expect(body.note).toBe('student project')
    expect(new Date(body.expires_at).getFullYear()).toBe(2099)
  })

  it('defaults Pro to a future expiry and Free to no expiry', async () => {
    const user = userEvent.setup()
    const { fetchMock } = setup()
    await user.click(await screen.findByRole('radio', { name: /Pro/ }))
    expect(screen.getByLabelText('Expiry date')).not.toHaveValue('')
    await user.click(screen.getByRole('radio', { name: /Free/ }))
    expect(screen.getByLabelText('Expiry date')).toHaveValue('')
    await user.click(screen.getByRole('button', { name: 'Confirm' }))
    await waitFor(() => expect(fetchMock.mock.calls.some((c) => String(c[0]).endsWith('/subscription'))).toBe(true))
    expect(postBody(fetchMock)).toEqual({ plan: 'free', expires_at: null, note: null })
  })

  it('shows the server error inline and stays open', async () => {
    const user = userEvent.setup()
    const { onClose } = setup(() => ({ status: 422, body: { code: 'invalid_expiry', message: 'Server says the date is bad.' } }))
    await user.click(await screen.findByRole('radio', { name: /Pro/ }))
    await user.click(screen.getByRole('button', { name: 'Confirm' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Server says the date is bad.')
    expect(onClose).not.toHaveBeenCalled()
  })

  it('blocks a date in the past on the client', async () => {
    const user = userEvent.setup()
    setup()
    await user.click(await screen.findByRole('radio', { name: /Pro/ }))
    fireEvent.change(screen.getByLabelText('Expiry date'), { target: { value: '2001-01-01' } })
    expect(screen.getByRole('alert')).toHaveTextContent('must be in the future')
    expect(screen.getByRole('button', { name: 'Confirm' })).toBeDisabled()
  })

  it('Escape closes the dialog', async () => {
    const user = userEvent.setup()
    const { onClose } = setup()
    await screen.findByRole('radio', { name: /Pro/ })
    await user.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalled()
  })
})
