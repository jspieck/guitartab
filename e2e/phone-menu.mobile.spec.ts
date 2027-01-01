import { expect, test, type Page } from './test'
import { waitForEditorShell } from './helpers'
import { expectNoAxeViolations } from './axe'

/** Big win 51 A (the `mobile` project): landscape editing, saving and sharing, the song sheet's entries. */

type SharedFile = { name: string; size: number }

async function openPhone(page: Page, demo: 'riff' | 'arrangement' = 'riff'): Promise<void> {
  await waitForEditorShell(page, { demo })
  await expect(page.locator('#compactBar')).toBeVisible()
  const gotIt = page.getByRole('button', { name: 'Got it' })
  if (await gotIt.isVisible()) await gotIt.tap()
}

/** Playwright's Chromium has no share sheet: a stand-in that records the files, or fails with `error`. */
async function stubShare(page: Page, error?: string): Promise<void> {
  await page.addInitScript((name) => {
    const shared: SharedFile[] = []
    Object.assign(window, { sharedFiles: shared })
    Object.defineProperties(navigator, {
      canShare: { value: () => true, configurable: true },
      share: {
        configurable: true,
        value: async ({ files }: { files: File[] }) => {
          if (name) throw new DOMException('refused', name)
          shared.push(...files.map((file) => ({ name: file.name, size: file.size })))
        },
      },
    })
  }, error)
}

const sharedFiles = (page: Page) =>
  page.evaluate(() => (window as unknown as { sharedFiles: SharedFile[] }).sharedFiles)

async function openMenu(page: Page) {
  await page.locator('#compactMoreButton').tap()
  const menu = page.locator('#compactMoreMenu')
  await expect(menu).toBeVisible()
  return menu
}

/** Share of the window's height the tab has. */
async function tabShare(page: Page): Promise<number> {
  const box = (await page.locator('#mainContent').boundingBox())!
  return box.height / page.viewportSize()!.height
}

test.describe('editing leaves room for the tab', () => {
  for (const { width, height, least } of [
    { width: 390, height: 844, least: 0.5 },
    { width: 375, height: 667, least: 0.5 },
    { width: 844, height: 390, least: 0.45 },
    // A big phone held sideways: wider than the compact layout's 899 px.
    { width: 915, height: 412, least: 0.45 },
    { width: 667, height: 375, least: 0.45 },
  ]) {
    test(`${width}x${height}`, async ({ page }) => {
      await page.setViewportSize({ width, height })
      await openPhone(page)
      await page.locator('#phoneMode-edit').tap()
      const pad = page.locator('#touchNotePad')
      await expect(pad).toBeVisible()
      expect(await tabShare(page)).toBeGreaterThanOrEqual(least)

      // Recent frets come only where the tab keeps its share, and every row of the pad is on screen.
      for (const fret of [5, 7, 8]) await pad.locator(`[data-fret="${fret}"]`).tap()
      if (height === 844) await expect(pad.locator('[data-recent-fret]')).toHaveText(['8', '7', '5'])
      expect(await tabShare(page)).toBeGreaterThanOrEqual(least)
      const lengths = (await pad.locator('.note-pad__lengths').boundingBox())!
      expect(lengths.y + lengths.height).toBeLessThanOrEqual(height)

      // The other pages are no higher.
      for (const tab of ['effects', 'bar', 'text', 'notes']) {
        await page.locator(`#touchPadTab-${tab}`).tap()
        expect(await tabShare(page), tab).toBeGreaterThanOrEqual(least)
      }

      // The tab was fitted to its new width: nothing runs under the pad.
      const right = await page.locator('#mainContent').evaluate((main) => main.getBoundingClientRect().right)
      await expect
        .poll(async () => {
          const edges = await page
            .locator('.tab-row')
            .evaluateAll((rows) => rows.map((row) => row.getBoundingClientRect().right))
          return Math.max(...edges)
        })
        .toBeLessThanOrEqual(right + 1)

      // The fretboard instead of the numbers keeps to it too.
      await pad.getByRole('button', { name: 'Fretboard', exact: true }).tap()
      await expect(page.locator('#touchFretboard')).toBeVisible()
      expect(await tabShare(page)).toBeGreaterThanOrEqual(least)
    })
  }

  test('turning the phone keeps the pad open', async ({ page }) => {
    await page.setViewportSize({ width: 412, height: 915 })
    await openPhone(page)
    await page.locator('#phoneMode-edit').tap()
    await page.setViewportSize({ width: 915, height: 412 })
    await expect(page.locator('#touchNotePad')).toBeVisible()
    await expect(page.locator('#completeBar')).toHaveCount(0)
    await expect.poll(() => tabShare(page)).toBeGreaterThanOrEqual(0.45)
  })
})

test.describe('saving from the phone menu', () => {
  test('offers every format and shares the file', async ({ page }) => {
    await stubShare(page)
    await openPhone(page)
    const formats = await page.evaluate(async () =>
      (await import('/src/utils/exportFormats.ts')).EXPORT_OPTIONS.map((option) => option.format),
    )
    for (const format of formats) {
      const menu = await openMenu(page)
      await menu.locator('#compactSaveAs').tap()
      await page.locator(`#compactSave-${format}`).tap()
      await expect(page.locator('.phone-sheet')).toHaveCount(0)
      const count = formats.indexOf(format) + 1
      await expect.poll(async () => (await sharedFiles(page)).length).toBe(count)
    }
    const files = await sharedFiles(page)
    const extensions = files.map((file) => file.name.split('.').pop())
    expect(extensions).toEqual(['gt', 'gp', 'gpx', 'gp5', 'musicxml', 'mid', 'mid', 'cho'])
    for (const file of files) expect(file.size, file.name).toBeGreaterThan(20)
  })

  test('downloads when the share sheet refuses the file', async ({ page }) => {
    await stubShare(page, 'NotAllowedError')
    await openPhone(page)
    const menu = await openMenu(page)
    await menu.locator('#compactSaveAs').tap()
    const download = page.waitForEvent('download')
    await page.locator('#compactSave-gt').tap()
    expect((await download).suggestedFilename()).toMatch(/\.gt$/)
    await expect(page.locator('#notificationEmblem')).toContainText('is in your downloads')
  })

  test('exports a PDF at paper width and puts the phone layout back', async ({ page }) => {
    await stubShare(page)
    await openPhone(page, 'arrangement')
    const width = await page.locator('.tab-svg').getAttribute('width')
    await (await openMenu(page)).locator('#compactExportPdf').tap()
    await expect.poll(() => sharedFiles(page), { timeout: 20_000 }).toHaveLength(1)
    const [file] = await sharedFiles(page)
    expect(file.name).toBe('Open Road.pdf')
    expect(file.size).toBeGreaterThan(10_000)
    await expect(page.locator('.tab-svg')).toHaveAttribute('width', width!)
  })
})

test.describe('what only the desktop chrome opened', () => {
  test('song info, drafts and the chord library open from the song sheet, the mixer from the tracks', async ({
    page,
  }) => {
    await openPhone(page, 'arrangement')
    for (const [entry, dialog] of [
      ['#compactSongInfo', '#infoModal'],
      ['#compactMixer', '#mixerModal'],
      ['#compactChordLibrary', '#chordManagerModal'],
    ]) {
      if (entry === '#compactMixer') await page.locator('#compactTracks').tap()
      else await openMenu(page)
      await page.locator(entry).tap()
      await expect(page.locator(dialog)).toHaveClass(/active/)
      await page.locator(`${dialog} .modal_close`).tap()
      await expect(page.locator(dialog)).not.toHaveClass(/active/)
    }
    await (await openMenu(page)).locator('#compactRecoverDrafts').tap()
    const drafts = page.locator('.autosave-drafts')
    await expect(drafts).toBeVisible()
    const box = (await drafts.boundingBox())!
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width)
  })

  test('the sheet view shows the score, standard notation and the tab options', async ({ page }) => {
    await openPhone(page, 'arrangement')
    await (await openMenu(page)).locator('#compactSheetView').tap()
    const sheet = page.locator('#sheetViewModal')
    await expect(sheet).toHaveClass(/active/)
    await expectNoAxeViolations(page, '#sheetViewModal')

    await sheet.locator('#sheetLayout-score').tap()
    await expect(sheet.locator('#sheetLayout-score')).toHaveAttribute('aria-checked', 'true')
    const scoreTracks = () =>
      page.evaluate(
        async () => (await import('/src/services/editor/scoreLayout.ts')).scoreTrackIds()?.length ?? 0,
      )
    await expect.poll(scoreTracks).toBe(4)
    // The track names fit the narrow page margin instead of running off the screen.
    await expect(page.locator('.score-track-name').first()).toBeAttached()
    const nameLefts = await page
      .locator('.score-track-name')
      .evaluateAll((names) => names.map((name) => name.getBoundingClientRect().left))
    expect(Math.min(...nameLefts)).toBeGreaterThanOrEqual(0)
    await sheet.locator('#sheetLayout-track').tap()
    await expect.poll(scoreTracks).toBe(0)

    await sheet.locator('#viewOption-rhythmStemsToggle').tap()
    await sheet.locator('#viewOption-multiRestToggle').tap()
    await sheet.locator('#notationMode-both').tap()
    await expect(page.locator('.vf-stavenote').first()).toBeAttached({ timeout: 20_000 })
    const settings = await page.evaluate(async () => {
      const { default: Settings } = await import('/src/stores/settingsState.ts')
      return [Settings.tabRhythmOnStems, Settings.multiBarRests, Settings.vexFlowIsActive]
    })
    expect(settings).toEqual([true, true, true])
  })

  test('the theme follows the system on a first visit; the menu choice stays', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' })
    await openPhone(page)
    const body = page.locator('body')
    await expect(body).toHaveAttribute('id', 'darkMode')
    const theme = (await openMenu(page)).locator('#compactTheme')
    await expect(theme).toHaveAttribute('aria-checked', 'true')
    await theme.tap()
    await expect(body).toHaveAttribute('id', 'lightMode')
    await page.reload()
    await page.waitForSelector('html[data-editor-ready]', { state: 'attached' })
    await expect(body).toHaveAttribute('id', 'lightMode')
  })

  test('every phone control named in phoneMenu.ts exists', async ({ page }) => {
    await openPhone(page)
    const controls = await page.evaluate(async () => {
      const { PHONE_CONTROLS, PHONE_MENU_ENTRIES } = await import('/src/services/phoneMenu.ts')
      const entries = Object.values(PHONE_MENU_ENTRIES).flat()
      const more = PHONE_MENU_ENTRIES.more
      return [
        ...Object.values(PHONE_CONTROLS),
        ...entries
          .filter((entry) => entry.shown?.() !== false)
          .map((entry) => ({ at: more.includes(entry) ? 'save' : 'songSheet', selector: `#${entry.id}` })),
      ]
    })
    const expectAll = async (place: string) => {
      for (const { at, selector } of controls)
        if (at === place) await expect(page.locator(selector), selector).toHaveCount(1)
    }
    await expectAll('play')
    await page.locator('#phoneMode-practice').tap()
    await expectAll('practice')
    await page.locator('#phoneMode-edit').tap()
    await expectAll('edit')
    await openMenu(page)
    await expectAll('songSheet')
    await page.locator('#compactSaveAs').tap()
    await expectAll('save')
    await page.keyboard.press('Escape')
    await openMenu(page)
    await page.locator('#compactSheetView').tap()
    await expect(page.locator('#sheetViewModal')).toHaveClass(/active/)
    await expectAll('sheetView')
  })
})

test('the note sheet has key, clef and signs, rhythm and voice, and no keyboard hints', async ({ page }) => {
  await openPhone(page)
  const openSheet = () =>
    page.evaluate(async () => {
      const { openNoteMenu } = await import('/src/stores/toolbarUiState.ts')
      openNoteMenu(100, 300, { sheet: true })
    })
  await openSheet()
  const sheet = page.locator('#noteMenu')
  await expect(sheet.getByRole('menuitem', { name: 'Paste', exact: true })).toBeVisible()
  await expect(sheet.locator('.note-menu__hint')).toHaveCount(0)

  await sheet.locator('#noteMenu-rhythm').tap()
  const voices = sheet.getByRole('group', { name: 'Rhythm and voice' })
  await expect(voices.getByRole('menuitemcheckbox', { name: 'Voice 1' })).toHaveAttribute(
    'aria-checked',
    'true',
  )
  await expect(voices.getByRole('menuitemcheckbox', { name: 'Tuplet' })).toBeVisible()

  for (const [name, dialog] of [
    ['Key signature', '#keySignatureModal'],
    ['Clef', '#clefModal'],
    ['Segno, Coda, D.S., D.C.…', '#directionModal'],
  ]) {
    if (!(await sheet.isVisible())) await openSheet()
    await sheet.locator('#noteMenu-bar').tap()
    await sheet.getByRole('group', { name: 'Bar' }).getByText(name, { exact: true }).tap()
    await expect(page.locator(dialog)).toHaveClass(/active/)
    await page.locator(`${dialog} .modal_close`).tap()
  }
})

test.describe('at 375 px', () => {
  test.use({ viewport: { width: 375, height: 812 } })

  test('the first-run card stays on screen', async ({ page }) => {
    await waitForEditorShell(page, { demo: 'arrangement' })
    const box = (await page.locator('#firstRunHint').boundingBox())!
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width).toBeLessThanOrEqual(375)
  })

  test('the practice sheet has app-styled selects and speaks touch', async ({ page }) => {
    await openPhone(page)
    await page.locator('#compactSpeed').tap()
    await page.locator('#compactPracticeOptions').tap()
    const sheet = page.locator('#practiceModal')
    await expect(sheet).toHaveClass(/active/)
    await expect(sheet).not.toContainText(/sequencer|drag/i)
    for (const select of await sheet.locator('select').all())
      await expect(select).toHaveCSS('border-top-left-radius', '10px')
    await expectNoAxeViolations(page, '#practiceModal')
  })
})
