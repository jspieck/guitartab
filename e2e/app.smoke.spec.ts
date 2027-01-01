import { stat } from 'node:fs/promises'
import { expect, test, type Page } from './test'

/**
 * Smoke set (audit Big win 35): the main paths through the UI only, no `/src` imports, so it
 * runs against the production build too (`playwright.smoke.config.ts`: `vite preview`, Chromium,
 * Firefox and WebKit). The chunk cycle that crashed only the production build would have failed
 * here. Also part of the normal suite on the dev server.
 */

const FILES = 'e2e/fixtures/files'
const REAL = `${FILES}/real/alphatab`
const IMPORTS = [
  `${REAL}/guitarpro3-notes.gp3`,
  `${REAL}/guitarpro4-notes.gp4`,
  `${REAL}/guitarpro5-chords.gp5`,
  `${REAL}/guitarpro6-notes.gpx`,
  `${REAL}/guitarpro7-notes.gp`,
  `${REAL}/musicxml4-partwise-basic.xml`,
  `${REAL}/musicxml3-compressed.mxl`,
  `${FILES}/two-bars.mid`,
  `${FILES}/showcase.gt`,
]
const EXPORTS: [format: string, extension: RegExp][] = [
  ['gt', /\.gt$/],
  ['gp', /\.gp$/],
  ['gpx', /\.gpx$/],
  ['gp5', /\.gp5$/],
  ['musicxml', /\.musicxml$/],
  ['midi', /\.mid$/],
]
// Action in the File or Tools menu → the dialog it opens (each dialog is its own lazy chunk).
const DIALOG_BUTTONS: [button: string, dialog: string][] = [
  ['exampleSongs', '#exampleSongsModal'],
  ['exportAudio', '#audioExportModal'],
  ['chordManagerButton', '#chordManagerModal'],
  ['guitarEyeToggle', '#guitarModal'],
  ['pianoEyeToggle', '#pianoModal'],
]

/** Uncaught errors and console errors; a failed chunk load shows up as one of them. */
function collectErrors(page: Page): string[] {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`))
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`)
  })
  return errors
}

async function openEditor(page: Page): Promise<void> {
  await page.addInitScript(() => localStorage.setItem('guitartab:demoSong', 'riff'))
  await page.goto('/')
  await page.waitForSelector('html[data-editor-ready]', { state: 'attached', timeout: 30_000 })
  await expect(page.locator('.tab-row').first()).toBeVisible()
}

const fretsShown = (page: Page) => page.locator('.tab-row text').allTextContents()

test.describe('smoke', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1500, height: 950 })
  })

  test('loads, enters a note, undoes it, plays and stops', async ({ page }) => {
    const errors = collectErrors(page)
    await openEditor(page)
    const sevens = async () => (await fretsShown(page)).filter((text) => text.trim() === '7').length
    const before = await sevens()
    await page
      .locator('.string-click-area')
      .first()
      .click({ position: { x: 80, y: 4 } })
    await page.keyboard.press('7')
    await expect.poll(sevens).toBe(before + 1)
    await page.keyboard.press('Control+z')
    await expect.poll(sevens).toBe(before)

    await page.waitForSelector('html[data-soundfont-ready]', { state: 'attached', timeout: 60_000 })
    await page.locator('#play').click()
    await expect(page.locator('#play')).toHaveClass(/playing/)
    await page.locator('#stopButton').click()
    await expect(page.locator('#play')).not.toHaveClass(/playing/)
    expect(errors).toEqual([])
  })

  test('imports every format', async ({ page }) => {
    const errors = collectErrors(page)
    await openEditor(page)
    const input = page.locator('input[type="file"][accept*=".gp5"]').first()
    for (const file of IMPORTS) {
      await input.setInputFiles(file)
      // The wheel shows while the file is read; a failure logs "Import failed" and shows an error banner.
      await expect(page.locator('#loadingWheel'), file).toBeHidden()
      await expect(page.locator('#notificationEmblem.notification-error'), file).toHaveCount(0)
      await expect(page.locator('.tab-row').first(), file).toBeVisible()
    }
    expect(errors).toEqual([])
  })

  test('exports every format', async ({ page }) => {
    const errors = collectErrors(page)
    await openEditor(page)
    for (const [format, extension] of EXPORTS) {
      await page.locator('#downloadGP').click()
      const downloading = page.waitForEvent('download')
      await page.locator(`#download-${format}`).click()
      const download = await downloading
      expect(download.suggestedFilename(), format).toMatch(extension)
      expect((await stat((await download.path())!)).size, format).toBeGreaterThan(100)
    }
    expect(errors).toEqual([])
  })

  test('opens dialogs (lazy chunks) and closes them with Escape', async ({ page }) => {
    const errors = collectErrors(page)
    await openEditor(page)
    for (const [button, dialog] of DIALOG_BUTTONS) {
      const menu = ['exampleSongs', 'exportAudio'].includes(button) ? '#fileMenuButton' : '#toolsMenuButton'
      await page.locator(menu).click()
      await page.locator(`#${button}-menuitem`).click()
      await expect(page.locator(dialog), button).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(page.locator(dialog), button).toBeHidden()
    }
    await page.keyboard.press('?')
    await expect(page.getByRole('dialog', { name: /shortcuts/i })).toBeVisible()
    expect(errors).toEqual([])
  })

  test('switches to the phone layout and back', async ({ page }) => {
    const errors = collectErrors(page)
    await openEditor(page)
    await page.setViewportSize({ width: 390, height: 844 })
    await expect(page.locator('#compactBar')).toBeVisible()
    await expect(page.locator('.tab-row').first()).toBeVisible()
    await page.setViewportSize({ width: 1500, height: 950 })
    await expect(page.locator('#compactBar')).toBeHidden()
    await expect(page.locator('#play')).toBeVisible()
    expect(errors).toEqual([])
  })
})
