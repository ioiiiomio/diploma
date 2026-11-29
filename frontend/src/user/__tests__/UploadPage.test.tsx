import { fireEvent, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../../api/http'
import { makeMe, PRO_PLAN, renderWithProviders } from '../../test/utils'
import { readAudioDuration } from '../audio'
import { uploadJob } from '../uploadJob'
import UploadPage from '../UploadPage'

vi.mock('../audio', () => ({ readAudioDuration: vi.fn() }))
vi.mock('../uploadJob', () => ({ uploadJob: vi.fn() }))

const mockedDuration = vi.mocked(readAudioDuration)
const mockedUpload = vi.mocked(uploadJob)

function pick(name: string, type = 'audio/mpeg', size = 1024) {
  const file = new File([new Uint8Array(size)], name, { type })
  const input = document.querySelector('input[type="file"]') as HTMLInputElement
  fireEvent.change(input, { target: { files: [file] } })
  return file
}

beforeEach(() => {
  vi.clearAllMocks()
  mockedDuration.mockResolvedValue(600) // 10 minutes
})

describe('UploadPage', () => {
  it('rejects a wrong file type before reading the audio', async () => {
    renderWithProviders(<UploadPage />)
    pick('notes.txt', 'text/plain')
    expect(await screen.findByRole('alert')).toHaveTextContent(/unsupported file type/i)
    expect(screen.getByRole('button', { name: /start summarizing/i })).toBeDisabled()
    expect(mockedDuration).not.toHaveBeenCalled()
  })

  it('rejects files over the size limit', async () => {
    renderWithProviders(<UploadPage />)
    const file = new File(['x'], 'big.mp3', { type: 'audio/mpeg' })
    Object.defineProperty(file, 'size', { value: 600 * 1024 * 1024 })
    fireEvent.change(document.querySelector('input[type="file"]')!, { target: { files: [file] } })
    expect(await screen.findByRole('alert')).toHaveTextContent(/maximum 500 MB/i)
    expect(screen.getByRole('button', { name: /start summarizing/i })).toBeDisabled()
  })

  it('rejects audio longer than 2 hours (duration read in the browser)', async () => {
    mockedDuration.mockResolvedValue(130 * 60)
    renderWithProviders(<UploadPage />, { me: makeMe({ plan: PRO_PLAN, minutes_left: 600 }) })
    pick('long.mp3')
    expect(await screen.findByRole('alert')).toHaveTextContent(/longer than 120 minutes/i)
    expect(screen.getByRole('button', { name: /start summarizing/i })).toBeDisabled()
  })

  it('warns, without blocking, when the file exceeds the plan limit', async () => {
    mockedDuration.mockResolvedValue(31 * 60)
    renderWithProviders(<UploadPage />) // Free: 30 min per file
    pick('forty.mp3')
    expect(await screen.findByRole('status')).toHaveTextContent(/up to 30 minutes/i)
    expect(screen.getByRole('button', { name: /start summarizing/i })).toBeEnabled()
  })

  it('disables Compare mode when the plan does not allow it', () => {
    renderWithProviders(<UploadPage />)
    const compare = screen.getByRole('radio', { name: /compare/i })
    expect(compare).toBeDisabled()
    expect(screen.getByText(/not available on your plan/i)).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: /^filtered/i })).toBeChecked()
  })

  it('enables Compare mode on a plan that allows it', () => {
    renderWithProviders(<UploadPage />, { me: makeMe({ plan: PRO_PLAN, minutes_left: 590 }) })
    expect(screen.getByRole('radio', { name: /compare/i })).toBeEnabled()
  })

  it('hides the threshold control in baseline mode', async () => {
    renderWithProviders(<UploadPage />)
    expect(screen.getByRole('slider')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('radio', { name: /baseline/i }))
    expect(screen.queryByRole('slider')).not.toBeInTheDocument()
  })

  it('uploads with the chosen options and navigates to the job page', async () => {
    mockedUpload.mockResolvedValue({ job_id: 'abc-123' })
    renderWithProviders(<UploadPage />, { me: makeMe({ plan: PRO_PLAN, minutes_left: 590 }) })
    const file = pick('lecture.mp3')
    await waitFor(() => expect(screen.getByRole('button', { name: /start summarizing/i })).toBeEnabled())

    await userEvent.type(screen.getByLabelText(/title/i), 'My lecture')
    await userEvent.click(screen.getByRole('radio', { name: 'Русский' }))
    await userEvent.click(screen.getByRole('radio', { name: /compare/i }))
    fireEvent.change(screen.getByRole('slider'), { target: { value: '3' } })
    await userEvent.click(screen.getByRole('button', { name: /start summarizing/i }))

    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/jobs/abc-123'))
    expect(mockedUpload).toHaveBeenCalledTimes(1)
    const form = mockedUpload.mock.calls[0][0]
    expect(form.get('file')).toBe(file)
    expect(form.get('lang')).toBe('ru')
    expect(form.get('mode')).toBe('both')
    expect(form.get('title')).toBe('My lecture')
    expect(form.get('threshold')).toBe('3')
  })

  it('shows the translated reason when the server refuses the upload', async () => {
    mockedUpload.mockRejectedValue(
      new ApiError(403, 'quota_exceeded', 'raw', { minutes_used: 55, monthly_minutes: 60, minutes_left: 5 }),
    )
    renderWithProviders(<UploadPage />)
    pick('lecture.mp3')
    await waitFor(() => expect(screen.getByRole('button', { name: /start summarizing/i })).toBeEnabled())
    await userEvent.click(screen.getByRole('button', { name: /start summarizing/i }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Monthly limit reached: 55 of 60 min used, 5 min left')
    expect(screen.getByTestId('location')).toHaveTextContent('/')
  })
})
