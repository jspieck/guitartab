import { expect, test, type Page } from './test'

/**
 * Slow hardware, measured (audit Big win 31): the production build (playwright.startup.config.ts)
 * with Chrome's CPU throttling, the closest a CI machine gets to a mid-range phone. Startup on
 * a phone-sized screen, opening a long song, typing a fret into it and playing it. The numbers
 * are logged so a trend shows in the CI log (HANDOVER 3.59 has the numbers).
 */
const LONG_SONG = 'e2e/fixtures/files/real/mutopia/900-eine-kleine-nachtmusik-mvt1.mid'

// Measured here (4 runs) after the rest-sign fix: ×4 phone ready 1052–1410 ms, longest task
// 481–730 ms; ×6 1643–2309 / 754–1119 ms; long song open 1335–1977 ms, keystroke 95–187 ms,
// 2 late frames. Before it the longest task was 1193 ms (×4) and 1835 ms (×6). CI runners are
// slower than this PC, so the limits double there (CPU throttling slows relative to the host).
const SLOWER = process.env.CI ? 2 : 1
const LIMITS = {
  4: { readyMs: 2500, longestTaskMs: 1000, openSongMs: 3000, keystrokeMs: 300, playJankFrames: 10 },
  6: { readyMs: 3500, longestTaskMs: 1500 },
} as const
const limit = (value: number) => value * SLOWER

async function throttle(page: Page, rate: number): Promise<void> {
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Emulation.setCPUThrottlingRate', { rate })
}

/** Records long tasks from the first script on. */
async function watchLongTasks(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const state = window as unknown as { __longTasks: number[] }
    state.__longTasks = []
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) state.__longTasks.push(entry.duration)
    }).observe({ type: 'longtask', buffered: true })
  })
}

const longestTask = (page: Page) =>
  page.evaluate(() => Math.max(0, ...(window as unknown as { __longTasks: number[] }).__longTasks))

async function openEditor(page: Page): Promise<number> {
  await page.addInitScript(() => localStorage.setItem('guitartab:demoSong', 'riff'))
  await page.goto('/')
  await page.waitForSelector('html[data-editor-ready]', { state: 'attached', timeout: 60_000 })
  return page.evaluate(() => performance.now())
}

function log(text: string): void {
  process.stdout.write(`[throttled] ${text}\n`)
}

for (const rate of [4, 6] as const) {
  test(`phone startup with the CPU ${rate}× slower`, async ({ page }) => {
    test.setTimeout(120_000)
    await page.setViewportSize({ width: 412, height: 860 })
    await watchLongTasks(page)
    await throttle(page, rate)
    const readyMs = await openEditor(page)
    // The idle work after ready (dialogs, SoundFont) counts too.
    await page.waitForTimeout(3000)
    const longest = await longestTask(page)
    log(`×${rate} phone: ready ${readyMs.toFixed(0)} ms, longest task ${longest.toFixed(0)} ms`)
    expect(readyMs).toBeLessThan(limit(LIMITS[rate].readyMs))
    expect(longest).toBeLessThan(limit(LIMITS[rate].longestTaskMs))
  })
}

test('a long song with the CPU 4× slower: open, type a fret, play', async ({ page }) => {
  test.setTimeout(180_000)
  const limits = LIMITS[4]
  await page.setViewportSize({ width: 1400, height: 900 })
  await openEditor(page)
  await page.waitForSelector('html[data-soundfont-ready]', { state: 'attached', timeout: 60_000 })
  await throttle(page, 4)

  // Open: from choosing the file to the new song's rows on screen.
  await page.evaluate(() => {
    ;(window as unknown as { __openStart: number }).__openStart = performance.now()
  })
  await page.locator('input[type="file"][accept*=".gp5"]').first().setInputFiles(LONG_SONG)
  await expect(page.locator('#loadingWheel')).toBeHidden({ timeout: 30_000 })
  await expect
    .poll(async () => Number(await page.locator('.tab-svg').getAttribute('height')))
    .toBeGreaterThan(3000)
  const openMs = await page.evaluate(
    () => performance.now() - (window as unknown as { __openStart: number }).__openStart,
  )

  // Keystroke to paint, as e2e/perf-note-entry.spec.ts measures it.
  await page
    .locator('.string-click-area')
    .first()
    .click({ position: { x: 80, y: 4 } })
  const samples: number[] = []
  for (let index = 0; index < 9; index += 1) {
    const key = String((index % 9) + 1)
    samples.push(
      await page.evaluate(async (digit) => {
        const start = performance.now()
        ;(document.activeElement ?? document.body).dispatchEvent(
          new KeyboardEvent('keydown', { key: digit, code: `Digit${digit}`, bubbles: true }),
        )
        await new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve, 0))),
        )
        return performance.now() - start
      }, key),
    )
    // Past the two-digit window, so every key is a new fret.
    await page.waitForTimeout(700)
  }
  samples.sort((a, b) => a - b)
  const keystroke = samples[Math.floor(samples.length / 2)]

  // Playback: frames later than 50 ms (three missed frames) during 4 s of playing.
  await page.keyboard.press('Escape')
  await page.locator('#play').click()
  await expect(page.locator('#play')).toHaveClass(/playing/)
  const jank = await page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        let late = 0
        let last = performance.now()
        const end = last + 4000
        const frame = (now: number) => {
          if (now - last > 50) late += 1
          last = now
          if (now < end) requestAnimationFrame(frame)
          else resolve(late)
        }
        requestAnimationFrame(frame)
      }),
  )
  await page.locator('#stopButton').click()

  log(
    `×4 long song: open ${openMs.toFixed(0)} ms, keystroke median ${keystroke.toFixed(0)} ms, frames over 50 ms while playing: ${jank}`,
  )
  expect(openMs).toBeLessThan(limit(limits.openSongMs))
  expect(keystroke).toBeLessThan(limit(limits.keystrokeMs))
  expect(jank).toBeLessThan(limit(limits.playJankFrames))
})
