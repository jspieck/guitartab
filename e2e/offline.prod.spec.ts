import { expect, test } from './test'

/**
 * The offline copy (Big win 22) on the production build (`npx vite build` first; run with
 * `npx playwright test -c playwright.startup.config.ts offline`): the service worker stores the
 * app and the SoundFont, and the editor then opens and loads its instruments with no network.
 * UI only: no /src imports on the built app.
 */
test('after one visit the editor opens and loads its instruments offline', async ({ page, context }) => {
  test.setTimeout(120_000)
  await page.goto('/')
  await page.waitForSelector('html[data-editor-ready]', { state: 'attached', timeout: 30_000 })
  // registered after the instruments and an idle moment; the SoundFont is stored after that
  await expect(page.locator('#offlineStatus')).toHaveText('Offline ready', { timeout: 60_000 })
  await expect(page.locator('#offlineStatus')).toHaveAttribute('title', /and plays/, { timeout: 60_000 })
  const soundFont = await page.evaluate(() => document.documentElement.dataset.soundfont ?? '')

  await context.setOffline(true)
  await page.reload()
  await page.waitForSelector('html[data-editor-ready]', { state: 'attached', timeout: 30_000 })
  await expect(page.locator('.tab-row').first()).toBeVisible()
  // the streamed SoundFont's range requests are answered from the stored file
  await page.waitForSelector('html[data-soundfont-ready]', { state: 'attached', timeout: 30_000 })
  if (soundFont) expect(await page.evaluate(() => document.documentElement.dataset.soundfont)).toBe(soundFont)
  // really offline: a file the worker never answers fails (navigator.onLine isn't emulated, so
  // the footer may still say 'Offline ready')
  expect(
    await page.evaluate(() =>
      fetch('/version.json').then(
        () => 'reached',
        () => 'failed',
      ),
    ),
  ).toBe('failed')

  // a dialog's chunk that was never opened comes from the precache
  await page.locator('#drumMixerOpen').click()
  await expect(page.getByRole('dialog', { name: /Mixer/ })).toBeVisible()
  await context.setOffline(false)
})
