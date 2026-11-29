import { expect, test } from '@playwright/test'

/** A valid 45-second 8 kHz 8-bit mono WAV, generated in memory (no fixture file in git). */
function silentWav(seconds: number, rate = 8000): Buffer {
  const data = Buffer.alloc(seconds * rate, 0x80)
  const h = Buffer.alloc(44)
  h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVE', 8); h.write('fmt ', 12)
  h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(rate, 24)
  h.writeUInt32LE(rate, 28); h.writeUInt16LE(1, 32); h.writeUInt16LE(8, 34); h.write('data', 36); h.writeUInt32LE(data.length, 40)
  return Buffer.concat([h, data])
}

const DEMO_PRO = { email: 'demo.pro@summyai.kz', password: process.env.DEMO_PASSWORD ?? 'Demo12345!' }

async function login(page: import('@playwright/test').Page, creds = DEMO_PRO) {
  await page.goto('/login')
  await page.getByLabel('Email').fill(creds.email)
  await page.getByLabel('Password', { exact: true }).fill(creds.password)
  await page.getByRole('button', { name: 'Log in' }).click()
  await expect(page.getByRole('heading', { name: 'New summary' })).toBeVisible()
}

test('upload → processing → results with transcript, filters and compare stats', async ({ page }) => {
  await login(page)

  await page.locator('input[type=file]').setInputFiles({ name: 'e2e-sample.wav', mimeType: 'audio/wav', buffer: silentWav(45) })
  await page.getByLabel('Title (optional)').fill('E2E happy path')
  await page.getByRole('radio', { name: 'Русский' }).check({ force: true })
  await page.getByRole('radio', { name: /Compare/ }).check({ force: true })
  await page.getByRole('button', { name: 'Start summarizing' }).click()

  // processing view, then the results of the mock pipeline
  await page.waitForURL(/\/jobs\/[0-9a-f-]{36}/)
  await expect(page.getByRole('heading', { name: 'Filtered summary' })).toBeVisible({ timeout: 60_000 })
  await expect(page.getByRole('heading', { name: 'Baseline summary' })).toBeVisible()
  await expect(page.getByText('[ТЕСТОВАЯ СВОДКА]').first()).toBeVisible() // RU mock summary
  await expect(page.getByText('Comparison stats')).toBeVisible()

  // transcript: importance badges carry number + label; the score filter narrows the list
  const status = page.getByTestId('segment-count')
  await expect(status).toBeVisible()
  const before = (await status.textContent()) ?? ''
  await page.getByRole('button', { name: /Core point/ }).first().click()
  await expect(status).not.toHaveText(before)

  // history lists the new job
  await page.getByRole('link', { name: 'History' }).click()
  await expect(page.getByText('E2E happy path').first()).toBeVisible()
})

test('a Free user cannot use compare mode, and /admin is closed to non-admins', async ({ page }) => {
  await login(page, { email: 'demo.free@summyai.kz', password: DEMO_PRO.password })
  await expect(page.getByText('Not available on your plan')).toBeVisible()
  await page.goto('/admin')
  await expect(page).not.toHaveURL(/\/admin/)
})

test('admin sees users with their plan and can open the plan dialog', async ({ page }) => {
  await login(page, { email: process.env.ADMIN_EMAIL ?? 'admin@summyai.kz', password: process.env.ADMIN_PASSWORD ?? 'ChangeMe123!' })
  await page.goto('/admin/users')
  await page.getByPlaceholder(/Search by name or email/).fill('demo.') // robust on a DB with many users
  await expect(page.getByText('demo.pro@summyai.kz')).toBeVisible()
  await expect(page.getByText('demo.free@summyai.kz')).toBeVisible()
  await page.getByText('Demo Free').first().click()
  await page.getByRole('button', { name: /change plan/i }).first().click()
  await expect(page.getByRole('dialog')).toContainText('Change plan')
})
