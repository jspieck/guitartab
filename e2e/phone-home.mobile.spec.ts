import { expect, test, type Page } from './test'
import { waitForEditorShell } from './helpers'
import { expectNoAxeViolations } from './axe'

/** The phone's start screen (Big win 51, phase E; `mobile` project). */

const home = (page: Page) => page.locator('#phoneHome')
const title = (page: Page) =>
  page.evaluate(async () => (await import('/src/stores/song.ts')).default.songDescription.title)

async function visitAgain(page: Page): Promise<void> {
  await page.reload()
  await page.waitForSelector('html[data-editor-ready]', { state: 'attached' })
  await expect(home(page)).toBeVisible()
}

/** A first visit that played the demo song long enough for the list to have it. */
async function firstVisit(page: Page): Promise<void> {
  await waitForEditorShell(page, { demo: 'arrangement' })
  await expect(home(page)).toHaveCount(0)
  await page.getByRole('button', { name: 'Got it' }).tap()
  await expect
    .poll(
      () =>
        page.evaluate(
          async () => (await import('/src/services/phoneHome/recentSongs.ts')).recentSongsState.songs.length,
        ),
      { timeout: 15_000 },
    )
    .toBe(1)
}

test('the second visit starts there, and the last song goes on', async ({ page }) => {
  await firstVisit(page)
  await visitAgain(page)
  const song = page.locator('#homeContinue')
  await expect(song).toContainText('Open Road')
  await expect(song).toContainText('Acoustic Guitar')
  await expect(page.locator('#homeClose')).toHaveCount(0)
  // The empty song behind it is out of reach.
  await expect(page.locator('#compactBar')).toBeHidden()
  await page.keyboard.press('5')
  expect(await page.evaluate(async () => (await import('/src/services/songAutosave.ts')).isSongDirty())).toBe(
    false,
  )

  await song.tap()
  await expect(home(page)).toHaveCount(0)
  await expect(page.locator('.phone-top__title')).toHaveText('Open Road')
  await expect(page.locator('.tab-row').first()).toBeVisible()
})

test('a new song opens in Edit, is listed once it has a note, and can be removed', async ({ page }) => {
  await firstVisit(page)
  await visitAgain(page)
  await page.locator('#homeNewSong').tap()
  await expect(home(page)).toHaveCount(0)
  await expect(page.locator('#touchNotePad')).toBeVisible()
  await page.locator('#touchNotePad [data-fret="7"]').tap()
  page.on('dialog', (dialog) => void dialog.accept())
  await visitAgain(page)
  await expect(page.locator('#homeContinue')).toContainText('Untitled')
  // Its changes are in the list, so they aren't offered a second time.
  await expect(page.locator('#homeDraft')).toHaveCount(0)
  await expect(page.locator('#autosaveBanner')).toHaveCount(0)

  const demo = page.locator('.phone-home__recent li')
  await expect(demo).toHaveCount(1)
  await demo.getByRole('button', { name: 'Remove Open Road from the list' }).tap()
  await expect(demo).toHaveCount(0)
  await page.locator('#notificationAction').tap()
  await expect(demo).toHaveCount(1)
  await page.locator('#homeContinue').tap()
  await expect(page.locator('.tab-row').first()).toContainText('7')
})

test('a file, an example, a jam and the tuner open from it', async ({ page }) => {
  await waitForEditorShell(page)
  await visitAgain(page)
  await page.locator('#homeTuner').tap()
  await expect(page.locator('#tunerModal')).toHaveClass(/active/)
  await expect(page.locator('#tunerModal')).toBeInViewport()
  await page.locator('#tunerModal .modal_close').tap()
  await expect(page.locator('#tunerModal')).not.toHaveClass(/active/)
  await expect(home(page)).toBeVisible()

  await page.locator('#homeJam').tap()
  await expect(page.locator('#jamModal')).toHaveClass(/active/)
  await page.locator('#jamModal .modal_close').tap()

  // A file that can't be read leaves one here; a good one closes the screen.
  const choosing = page.waitForEvent('filechooser')
  await page.locator('#homeOpenFile').tap()
  const chooser = await choosing
  await chooser.setFiles({ name: 'broken.gt', mimeType: '', buffer: Buffer.from('nonsense') })
  await expect(page.locator('#notificationEmblem')).toContainText('Could not open broken.gt')
  await expect(home(page)).toBeVisible()

  await page.locator('#homeExamples').tap()
  await page.locator('#exampleSongsModal').getByRole('button', { name: /^Open/ }).first().tap()
  await expect(home(page)).toHaveCount(0, { timeout: 15_000 })
  expect(await title(page)).not.toBe('Untitled')
})

test('Home in the song menu covers the song and gives it back', async ({ page }) => {
  await waitForEditorShell(page)
  await expect(page.locator('#phoneMode-play')).toBeVisible()
  await page.locator('#compactMoreButton').tap()
  await page.locator('#compactHome').tap()
  await expect(home(page)).toBeVisible()
  await expect(page.locator('.phone-sheet')).toHaveCount(0)
  await page.locator('#homeClose').tap()
  await expect(home(page)).toHaveCount(0)
  await expect(page.locator('#compactBar')).toBeVisible()
})

test('the installed app starts there on its first visit, too', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: true }))
  await page.goto('/')
  await page.waitForSelector('html[data-editor-ready]', { state: 'attached' })
  await expect(home(page)).toBeVisible()
  await expect(home(page)).toContainText('Songs you open are kept here')
  await expect(page.locator('#firstRunHint')).toHaveCount(0)
})

test('changes only the drafts have are offered there', async ({ page }) => {
  await waitForEditorShell(page)
  await page.evaluate(async () => {
    const autosave = await import('/src/services/songAutosave.ts')
    const { setFret } = await import('/src/services/editor/noteCommands.ts')
    // As written by the desktop layout, which keeps no list.
    autosave.autosaveHooks.beforeSnapshot = undefined
    setFret(0, 0, 0, 0, 2, 11)
    await autosave.flushAutosave()
    const { layoutModeState } = await import('/src/stores/layoutModeState.ts')
    layoutModeState.compact = false
    indexedDB.deleteDatabase('guitartab-recent')
  })
  page.on('dialog', (dialog) => void dialog.accept())
  await visitAgain(page)
  await page.locator('#homeDraft').tap()
  await expect(home(page)).toHaveCount(0)
  await expect(page.locator('.tab-row').first()).toContainText('11')
})

for (const colorScheme of ['light', 'dark'] as const) {
  test.describe(colorScheme, () => {
    test.use({ colorScheme, contextOptions: { reducedMotion: 'reduce' } })

    test('fits, with 44 px targets and nothing for axe to find', async ({ page }) => {
      await firstVisit(page)
      await page.evaluate(addSongs)
      for (const viewport of [
        { width: 320, height: 568 },
        { width: 390, height: 844 },
        { width: 844, height: 390 },
      ]) {
        await page.setViewportSize(viewport)
        await visitAgain(page)
        await expect(page.locator('#homeRecentTitle')).toBeVisible()
        await expectNoAxeViolations(page)
        const { small, wide } = await home(page).evaluate((root) => ({
          small: [...root.querySelectorAll('button')]
            .map((button) => button.getBoundingClientRect())
            .filter((box) => box.width < 44 || box.height < 44).length,
          wide: root.scrollWidth - root.clientWidth,
        }))
        expect({ small, wide }).toEqual({ small: 0, wide: 0 })
      }
    })

    test('looks', { tag: '@visual' }, async ({ page }) => {
      await firstVisit(page)
      await page.evaluate(addSongs)
      for (const [turned, viewport] of [
        ['upright', { width: 390, height: 844 }],
        ['sideways', { width: 844, height: 390 }],
      ] as const) {
        await page.setViewportSize(viewport)
        await visitAgain(page)
        await page.evaluate(() => document.fonts.ready)
        await expect(page.locator('#homeRecentTitle')).toBeVisible()
        await page.waitForLoadState('networkidle')
        await expect(page).toHaveScreenshot(`home-${turned}-${colorScheme}.png`, {
          maxDiffPixelRatio: 0.01,
          animations: 'disabled',
        })
      }
    })
  })
}

/** Older entries beside the real one (only the list is shown, they are never opened). */
async function addSongs(): Promise<void> {
  const { recentSongsState } = await import('/src/services/phoneHome/recentSongs.ts')
  const entry = JSON.parse(JSON.stringify(recentSongsState.songs[0]))
  const database = await new Promise<IDBDatabase>((resolve) => {
    const request = indexedDB.open('guitartab-recent', 1)
    request.onsuccess = () => resolve(request.result)
  })
  const songs = database.transaction('songs', 'readwrite').objectStore('songs')
  const more = [
    ['Study in B minor', 'Fernando Sor', ['Nylon Guitar'], 'nylonGuitar'],
    [
      'Slow blues with a title that is too long for the line',
      '',
      ['Lead', 'Rhythm', 'Bass', 'Drums'],
      'eguitar',
    ],
    ['Riff idea', '', ['Guitar'], 'overdriveguitar'],
    ['Walking line', '', ['Bass'], 'bass'],
    ['Waltz', 'Anonymous', ['Piano', 'Violin'], 'piano'],
    ['Groove', '', ['Drums'], 'drums'],
    ['Campfire', '', ['Guitar'], 'guitar'],
    ['Hidden at first', '', ['Guitar'], 'guitar'],
  ] as const
  more.forEach(([name, artist, tracks, instrument], index) =>
    songs.put({
      ...entry,
      id: `old-${index}`,
      key: `old-${index}`,
      title: name,
      artist,
      tracks: [...tracks],
      instrument,
      usedAt: new Date(2024, 4, 20 - index).getTime(),
    }),
  )
  await new Promise((resolve) => (songs.transaction.oncomplete = resolve))
  database.close()
}
