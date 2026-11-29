import { defineConfig } from '@playwright/test'

// End-to-end tests run against a RUNNING stack (docker compose up) with the mock pipeline:
//   npm run e2e            (E2E_BASE_URL defaults to http://localhost:5173)
export default defineConfig({
  testDir: './e2e',
  timeout: 90_000,
  expect: { timeout: 30_000 },
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:5173',
    viewport: { width: 1366, height: 860 },
    trace: 'retain-on-failure',
  },
})
