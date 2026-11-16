import { expect, test, type Page } from '@playwright/test'

/**
 * The deployed site in a browser (Big win 33; playwright.live.config.ts, LIVE_URL). No access
 * to the app's modules here (it's the production build), so everything goes through the page:
 * console errors (including Content-Security-Policy reports), the editor and the instruments
 * starting, notes actually scheduled on Play, a lazy dialog loading, the version it says.
 */

/** Records console errors and warnings, page errors and whether audio buffers were started. */
async function watchPage(page: Page): Promise<string[]> {
  const problems: string[] = []
  page.on('console', (message) => {
    const text = message.text()
    // "[Report Only] Refused to …": what the CSP would block once enforced.
    if (message.type() === 'error' || /Content Security Policy/i.test(text))
      problems.push(`${message.type()}: ${text}`)
  })
  page.on('pageerror', (error) => problems.push(`page error: ${error.message}`))
  page.on('response', (response) => {
    if (response.status() >= 400) problems.push(`${response.status()} ${response.url()}`)
  })
  await page.addInitScript(() => {
    const counter = window as unknown as { __buffersStarted: number }
    counter.__buffersStarted = 0
    const start = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function (...args: Parameters<typeof start>) {
      counter.__buffersStarted += 1
      return start.apply(this, args)
    }
  })
  return problems
}

test('the site loads, plays and opens a dialog without errors', async ({ page, isMobile }) => {
  test.setTimeout(120_000)
  const problems = await watchPage(page)
  await page.goto('./')
  await page.waitForSelector('html[data-editor-ready]', { timeout: 30_000 })
  await page.waitForSelector('html[data-soundfont-ready]', { state: 'attached', timeout: 60_000 })

  // Play: on phones the transport is in the compact bar, on desktops in the toolbar.
  const play = page.locator(isMobile ? '#compactPlay' : '#play')
  await play.click()
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { __buffersStarted: number }).__buffersStarted), {
      timeout: 15_000,
    })
    .toBeGreaterThan(0)
  await play.click()

  // The deployed version is the one this page runs (a stale index.html would differ).
  const deployed = await page.evaluate(
    async () => (await (await fetch(`version.json?t=${Date.now()}`)).json()).version,
  )
  expect(deployed).toMatch(/^\d+\.\d+\.\d+\+[0-9a-f]{7}$/)
  if (!isMobile) {
    // A lazy dialog chunk (About), reached from the footer, says the same version.
    await page.locator('#footerVersion').click()
    await expect(page.locator('#aboutVersion')).toContainText(deployed.replace('+', ' ('))
  }

  expect(problems, problems.join('\n')).toEqual([])
})

test('the legal and help pages load', async ({ page }) => {
  for (const path of ['impressum.html', 'datenschutz.html', 'privacy.html', 'getting-started.html']) {
    const response = await page.goto(path)
    expect(response?.status(), path).toBe(200)
    await expect(page.locator('h1').first()).toBeVisible()
  }
})
