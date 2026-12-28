import { readFileSync } from 'node:fs'
import { expect, test, type Page } from './test'
import { waitForEditorShell } from './helpers'

const { version: VERSION } = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string }

/** Big win 33: the version in the footer and About, and the banner after a newer deploy. */

async function firstBeatFrets(page: Page): Promise<(number | null)[]> {
  return page.evaluate(async () => {
    const { default: Song } = await import('/src/stores/song.ts')
    return Array.from(Song.measures[0][0][0][0].notes, (note) => note?.fret ?? null)
  })
}

test('footer and About show the version', async ({ page }) => {
  await waitForEditorShell(page)
  await expect(page.locator('#footerVersion')).toHaveText(`v${VERSION}`)
  await page.locator('#footerVersion').click()
  // The dev server builds "+dev", so screenshots don't change with every commit.
  await expect(page.locator('#aboutVersion')).toHaveText(`Version ${VERSION} (dev)`)
})

test('a newer deployed version offers a reload that keeps the unsaved song', async ({ page }) => {
  let deployed = `${VERSION}+dev`
  await page.route('**/version.json*', (route) =>
    route.fulfill({ contentType: 'application/json', body: JSON.stringify({ version: deployed }) }),
  )
  await waitForEditorShell(page)
  const check = () =>
    page.evaluate(async () => {
      const { versionChecker } = await import('/src/services/versionCheck.ts')
      return versionChecker()?.check() ?? 'not started'
    })
  await expect.poll(check).toBeNull()
  await expect(page.locator('#notificationAction')).toHaveCount(0)

  // An unsaved edit: the top string of the first beat.
  await page
    .locator('.string-click-area')
    .first()
    .click({ position: { x: 80, y: 4 } })
  await page.keyboard.press('7')
  await expect.poll(() => firstBeatFrets(page)).toContain(7)

  deployed = '99.0.0+abcdef1'
  expect(await check()).toBe('99.0.0+abcdef1')
  await expect(page.locator('#notificationLabel')).toContainText('A new version is available')
  let leavePrompt = false
  page.on('dialog', (dialog) => {
    leavePrompt = true
    void dialog.accept()
  })
  await Promise.all([page.waitForEvent('load'), page.locator('#notificationAction').click()])
  await page.waitForSelector('html[data-editor-ready]', { state: 'attached', timeout: 30_000 })

  // Back without asking, without the "Restore unsaved changes" offer, and still unsaved.
  await expect.poll(() => firstBeatFrets(page)).toContain(7)
  expect(leavePrompt).toBe(false)
  await expect(page.locator('#autosaveBanner')).toHaveCount(0)
  expect(await page.evaluate(async () => (await import('/src/services/songAutosave.ts')).isSongDirty())).toBe(
    true,
  )
})

test('a long banner message wraps and keeps its button clickable', async ({ page }) => {
  await waitForEditorShell(page)
  await page.evaluate(async () => {
    const { reportUnexpectedError, resetErrorBannerThrottle } = await import('/src/services/globalErrors.ts')
    resetErrorBannerThrottle()
    reportUnexpectedError(new TypeError('Failed to fetch dynamically imported module: /assets/x.js'))
  })
  await expect(page.locator('#notificationLabel')).toContainText('could not be loaded')
  // Before the fix the text pushed the button out of the clipped banner.
  await page.locator('#notificationAction').click({ trial: true })
})
