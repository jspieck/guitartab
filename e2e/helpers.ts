import { expect, type Page } from '@playwright/test'

/**
 * Opens the editor. By default first-time visitors get the small one-track riff
 * (`src/data/demoSong.ts`), which most tests rely on; `demo: 'arrangement'` gives the
 * real multi-track demo song.
 */
export async function waitForEditorShell(
  page: Page,
  { demo = 'riff' }: { demo?: 'riff' | 'arrangement' } = {},
): Promise<void> {
  if (demo === 'riff') {
    await page.addInitScript(() => localStorage.setItem('guitartab:demoSong', 'riff'))
  }
  await page.goto('/')
  // Set once the first song is on screen (after the lazy demo arrangement, if any).
  await page.waitForSelector('html[data-editor-ready]', { state: 'attached', timeout: 30_000 })
  await page.waitForSelector('#content', { timeout: 30_000 })
  await page.waitForSelector('.guitar-tab-view', { timeout: 30_000 })
  await page.waitForSelector('.tab-row', { timeout: 30_000 })
}

/** Waits until the SoundFont is parsed, for tests that listen to or schedule instrument notes. */
export async function waitForSoundFont(page: Page): Promise<void> {
  await page.waitForSelector('html[data-soundfont-ready]', { state: 'attached', timeout: 60_000 })
}

const TOOLS_MENU = new Set([
  'tunerButton',
  'guitarEyeToggle',
  'pianoEyeToggle',
  'chordManagerButton',
  'songSheet',
  'jam',
  'grooves',
])

/** Runs an action of the File or the Tools menu, as a click on its entry. */
export async function runFromMenu(page: Page, actionId: string): Promise<void> {
  await page.locator(TOOLS_MENU.has(actionId) ? '#toolsMenuButton' : '#fileMenuButton').click()
  await page.locator(`#${actionId}-menuitem`).click()
}

/** Switches standard notation under the tab on or off (the Track view). */
export async function toggleClassicalNotation(page: Page): Promise<void> {
  await page.locator('#notationToggle').click()
}

/** Append empty measures via the Bar tab of the edit bar so the song spans many rows. */
export async function growSong(page: Page, extraMeasures = 80): Promise<void> {
  await page.locator('#barButton4').click()
  const addMeasure = page.locator('#addMeasure')
  for (let index = 0; index < extraMeasures; index += 1) {
    await addMeasure.click()
  }
  await expect
    .poll(async () => Number(await page.locator('.tab-svg').getAttribute('height')))
    .toBeGreaterThan(2500)
}

/** Switches a tab display option (tied parentheses, rhythm on stems, multi-bar rests) in the View menu. */
export async function toggleTabView(page: Page, actionId: string): Promise<void> {
  await page.locator('#viewMenuButton').click()
  await page.locator(`#${actionId}-menuitem`).click()
  await page.keyboard.press('Escape')
  await expect(page.locator('.tb-popover')).toHaveCount(0)
}

/** Benchmarks: the dev server's song invariant check walks the song twice per keystroke. */
export async function disableInvariantChecks(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const { setInvariantChecks } = await import('/src/services/editor/songInvariantCheck.ts')
    setInvariantChecks(false)
  })
}
