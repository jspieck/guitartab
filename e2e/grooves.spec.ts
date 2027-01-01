import { expect, test, type Page } from './test'
import { expectNoAxeViolations } from './axe'
import { runFromMenu, waitForEditorShell, waitForSoundFont } from './helpers'

test.use({ viewport: { width: 1400, height: 860 } })

// The groove library (audit Big win 52): browse, hear, fill.

/** Everything a preview must leave alone. */
const songState = (page: Page) =>
  page.evaluate(async () => {
    const { default: Song } = await import('/src/stores/song.ts')
    const { isSongDirty } = await import('/src/services/songAutosave.ts')
    const { undoHistory } = await import('/src/services/editor/editCommands.ts')
    const { currentLoopInterval } = await import('/src/services/editor/rangeSelection.ts')
    return {
      song: JSON.stringify([Song.tracks, Song.measures, Song.measureMeta, Song.bpm]),
      dirty: isSongDirty(),
      undo: undoHistory.peek()?.label ?? null,
      loop: JSON.stringify(currentLoopInterval()),
    }
  })

const playing = (page: Page) =>
  page.evaluate(async () => {
    const { settingsState } = await import('/src/stores/settingsState.ts')
    const { groovePreviewState } = await import('/src/stores/groovePreviewState.ts')
    return {
      song: settingsState.songPlaying,
      preview: groovePreviewState.playing != null,
      bar: groovePreviewState.bar,
    }
  })

/** Counts the sounds started from now on. */
const countSounds = (page: Page) =>
  page.evaluate(() => {
    const target = window as unknown as { __starts: number; __counting?: boolean }
    target.__starts = 0
    if (target.__counting) return
    target.__counting = true
    const start = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function (...args: []) {
      target.__starts += 1
      return start.apply(this, args)
    }
  })
const sounds = (page: Page) => page.evaluate(() => (window as unknown as { __starts: number }).__starts)

test.describe('grooves', () => {
  test('filters, shows a groove, fills the song as one undo step', async ({ page }) => {
    await waitForEditorShell(page)
    const before = await songState(page)
    await runFromMenu(page, 'grooves')
    const dialog = page.locator('#groovesModal')
    await expect(dialog).toBeVisible()
    await expectNoAxeViolations(page, '#groovesModal')

    await dialog.getByLabel('Genre').selectOption('Blues')
    await dialog.getByLabel('Time signature').selectOption('')
    await expect(dialog.locator('.groove-list__row').first()).toContainText('Blues')
    await dialog.getByLabel('Genre').selectOption('Rock')
    await dialog.getByLabel('Energy').selectOption('3')
    // arrow keys walk the list
    await dialog.locator('.groove-list__row').first().click()
    await page.keyboard.press('ArrowDown')
    const name = await dialog.locator('.groove-list__row--on .groove-list__name').innerText()
    await expect(dialog.locator('.grooves__name')).toHaveText(name)

    await dialog.getByLabel(/Whole song/).check()
    await expect(dialog.locator('#groovesStatus')).toHaveText('Adds a drum track.')
    await dialog.locator('#groovesFill').click()
    await expect(dialog.locator('#groovesStatus')).toContainText(`${name} is in`)
    const after = await songState(page)
    expect(after.undo).toBe(`Groove: ${name}`)
    expect(after.song).not.toBe(before.song)
    await page.evaluate(async () => (await import('/src/services/editor/editCommands.ts')).undoHistory.undo())
    expect((await songState(page)).song).toBe(before.song)
  })

  test('previews alone and with the song without touching it', async ({ page }) => {
    test.slow()
    await waitForEditorShell(page, { demo: 'arrangement' })
    await waitForSoundFont(page)
    // the user's own loop comes back after a preview with the song
    await page.evaluate(async () => (await import('/src/services/sectionLoops.ts')).loopBars(1, 1))
    const before = await songState(page)
    expect(before.dirty).toBe(false)
    await runFromMenu(page, 'grooves')
    const dialog = page.locator('#groovesModal')
    await countSounds(page)
    await dialog.locator('#groovesListen').click()
    await expect.poll(() => sounds(page), { timeout: 20_000 }).toBeGreaterThan(12)
    expect(await playing(page)).toMatchObject({ song: false, preview: true })
    // another groove while it plays is heard at once; the phrase shows the bar that sounds
    await dialog.locator('.groove-list__row').nth(3).click()
    await expect(dialog.locator('.grooves__phrase-bar--playing')).toHaveCount(1)
    await dialog.locator('#groovesListen').click()
    expect(await playing(page)).toMatchObject({ preview: false })

    await dialog.getByLabel(/Section/).check()
    await dialog.locator('#groovesListenSong').click()
    await expect.poll(() => playing(page), { timeout: 20_000 }).toMatchObject({ song: true, preview: true })
    await expect.poll(async () => (await playing(page)).bar, { timeout: 20_000 }).toBe(1)
    await dialog.locator('#groovesListenSong').click()
    expect(await playing(page)).toMatchObject({ song: false, preview: false })
    expect(await songState(page)).toEqual(before)

    // closing the dialog ends a preview too
    await dialog.locator('#groovesListenSong').click()
    await expect.poll(() => playing(page), { timeout: 20_000 }).toMatchObject({ song: true })
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
    await expect.poll(() => playing(page)).toMatchObject({ song: false, preview: false })
    expect(await songState(page)).toEqual(before)
  })

  test('writes drums for the riff of a track', async ({ page }) => {
    await waitForEditorShell(page, { demo: 'arrangement' })
    await runFromMenu(page, 'grooves')
    const dialog = page.locator('#groovesModal')
    await dialog.getByRole('tab', { name: 'Library' }).focus()
    await page.keyboard.press('ArrowRight')
    await expect(dialog.getByRole('tab', { name: 'For this riff' })).toBeFocused()
    await expect(dialog.locator('.groove-list__row')).toHaveCount(3)
    await expectNoAxeViolations(page, '#groovesModal')
    await expect(dialog.getByLabel('Follow').locator('option')).toHaveCount(3)
    const heard = await dialog.locator('#groovesBrowse').innerText()
    expect(heard).toMatch(/\d+ of the riff's \d+ notes stand out/)
    await dialog.getByLabel('Follow').selectOption({ index: 2 })
    await expect(dialog.locator('#groovesBrowse')).not.toHaveText(heard)
    await dialog.getByLabel(/Whole song/).check()
    await dialog.getByText('Half-time').first().click()
    await dialog.locator('#groovesFill').click()
    expect((await songState(page)).undo).toBe('Groove: Half-time')
  })

  test("a drum track's menu opens it on that track", async ({ page }) => {
    await waitForEditorShell(page, { demo: 'arrangement' })
    const drums = await page.evaluate(async () => {
      const { default: Song } = await import('/src/stores/song.ts')
      return Song.tracks.findIndex((track) => track.channel.index === 9)
    })
    await page.locator('#trackMenuGrooves').waitFor({ state: 'detached' })
    await page
      .getByRole('button', { name: /Drums.*(menu|options|track)/i })
      .last()
      .click()
    await page.locator('#trackMenuGrooves').click()
    await expect(page.locator('#groovesModal')).toBeVisible()
    expect(
      await page.evaluate(async () => (await import('/src/stores/song.ts')).default.currentTrackId),
    ).toBe(drums)
  })
})
