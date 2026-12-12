import { defineConfig, devices } from '@playwright/test'

/**
 * Smoke set on the production build (audit Big win 35): `npx vite build` first, then
 * `npx playwright test -c playwright.smoke.config.ts`. Runs `e2e/*.smoke.spec.ts` (UI only, no
 * `/src` imports) against `vite preview` in Chromium, Firefox and WebKit. Pick one with
 * `--project=firefox`; the browsers come from `npx playwright install firefox webkit`.
 */
const PORT = 4177
const BASE_URL = `http://127.0.0.1:${PORT}`
const CI = !!process.env.CI

export default defineConfig({
  testDir: './e2e',
  forbidOnly: CI,
  retries: CI ? 1 : 0,
  failOnFlakyTests: CI,
  workers: CI ? 2 : undefined,
  reporter: CI
    ? [['list'], ['github'], ['html', { open: 'never', outputFolder: 'playwright-report-smoke' }]]
    : 'list',
  timeout: 90_000,
  use: { baseURL: BASE_URL, trace: 'on-first-retry' },
  webServer: {
    command: `npx vite preview --host 127.0.0.1 --port ${PORT} --strictPort`,
    url: BASE_URL,
    reuseExistingServer: !CI,
    timeout: 60_000,
  },
  projects: [
    { name: 'chromium', testMatch: /\.smoke\.spec\.ts$/, use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', testMatch: /\.smoke\.spec\.ts$/, use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', testMatch: /\.smoke\.spec\.ts$/, use: { ...devices['Desktop Safari'] } },
  ],
})
