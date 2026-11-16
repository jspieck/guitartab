import { defineConfig, devices } from '@playwright/test'

/**
 * The deployed site in a real browser (Big win 33): `LIVE_URL=https://example.org npx playwright
 * test -c playwright.live.config.ts`. Run by .github/workflows/live-smoke.yml after each deploy
 * and once a day, next to scripts/deploy/live-smoke.mjs (headers, files, redirects). Also works
 * against `vite preview` (LIVE_URL=http://127.0.0.1:4176) to try it locally.
 */
const LIVE_URL = process.env.LIVE_URL
if (!LIVE_URL) throw new Error('Set LIVE_URL to the site to check, e.g. LIVE_URL=https://example.org')

export default defineConfig({
  testDir: './e2e',
  testMatch: /\.live\.spec\.ts$/,
  forbidOnly: !!process.env.CI,
  retries: 1,
  workers: 1,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: { baseURL: LIVE_URL.endsWith('/') ? LIVE_URL : `${LIVE_URL}/`, trace: 'retain-on-failure' },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1600, height: 1000 } } },
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
  ],
})
