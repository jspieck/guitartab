import { expect, test, type Page } from './test'
import { expectNoAxeViolations } from './axe'
import { waitForEditorShell, waitForSoundFont } from './helpers'

// Wide enough for the File buttons on the bar (at 1280 px they fold into the File menu).
test.use({ viewport: { width: 1400, height: 800 } })

// Backing tracks from a chord progression (audit Big win 39): the Jam dialog.

async function songState(page: Page) {
  return page.evaluate(async () => {
    const { default: Song } = await import('/src/stores/song.ts')
    const { currentLoopInterval } = await import('/src/services/editor/rangeSelection.ts')
    const { undoHistory } = await import('/src/services/editor/editCommands.ts')
    const chords = Song.measures[0]
      .flatMap((bar) => bar[0])
      .flatMap((beat) => (beat.chord ? [beat.chord.name] : []))
    const loop = currentLoopInterval()
    return {
      title: Song.songDescription.title,
      tracks: Song.tracks.map((track) => track.name),
      bars: Song.numMeasures,
      meter: `${Song.measureMeta[0].numerator}/${Song.measureMeta[0].denominator}`,
      bpm: Song.bpm,
      chords,
      loop: loop ? [loop.startBlock, loop.endBlock] : null,
      undo: undoHistory.peek()?.label ?? null,
    }
  })
}

/** File toolbar → Example songs → Jam (the File bar has no room for another button at 1280 px). */
async function openJam(page: Page) {
  await page.locator('#exampleSongs').click()
  await page.locator('#exampleSongsJam').click()
  await expect(page.locator('#exampleSongsModal')).toBeHidden()
}

function isPlaying(page: Page) {
  return page.evaluate(async () => (await import('/src/stores/settingsState.ts')).settingsState.songPlaying)
}

test.describe('jam', () => {
  test('types a progression, shows parse errors, creates a song and plays it round', async ({ page }) => {
    await waitForEditorShell(page)
    await openJam(page)
    const dialog = page.locator('#jamModal')
    await expect(dialog).toBeVisible()
    await expectNoAxeViolations(page, '#jamModal')

    const field = dialog.getByLabel('Chord progression')
    await field.fill('Am F Hm G')
    await expect(dialog.locator('#jamProgressionStatus')).toHaveText('"Hm" isn\'t a chord name I know')
    await expect(dialog.locator('#jamCreatePlay')).toBeDisabled()
    await field.fill('| Am | F | C G |')
    await expect(dialog.locator('#jamProgressionStatus')).toHaveText(
      '3 bars, 4 chords in 4/4, then an ending bar',
    )

    // A style brings its tempo and time signatures; three chords don't split a 4/4 bar.
    await dialog.getByLabel('Style').selectOption({ label: 'Pop ballad' })
    await expect(dialog.getByLabel('Tempo (BPM)')).toHaveValue('72')
    await expect(dialog.getByLabel('Pad')).toBeChecked()
    await field.fill('| Am F C |')
    await expect(dialog.locator('#jamProgressionStatus')).toContainText('a 4/4 bar splits into 1, 2, 4')
    await dialog.getByLabel('Time signature').selectOption('3/4')
    await expect(dialog.locator('#jamProgressionStatus')).toHaveText(
      '1 bar, 3 chords in 3/4, then an ending bar',
    )
    await field.fill('Am F C G')
    await dialog.getByLabel('Bars per chord').selectOption('2')

    await waitForSoundFont(page)
    await dialog.locator('#jamCreatePlay').click()
    await expect(dialog).toBeHidden()
    expect(await songState(page)).toEqual({
      title: 'Pop ballad jam',
      tracks: ['Acoustic Guitar', 'Pad', 'Bass', 'Drums'],
      bars: 9,
      meter: '3/4',
      bpm: 72,
      chords: ['Am', 'F', 'C', 'G', 'Am'],
      loop: [0, 7],
      undo: null,
    })
    await expect.poll(() => isPlaying(page)).toBe(true)
    // The tab names the chords and shows the loop.
    await expect(page.locator('#mainContent')).toContainText('Ending')
  })

  test('the 12-bar blues fills itself in; Create leaves it stopped', async ({ page }) => {
    await waitForEditorShell(page)
    await openJam(page)
    const dialog = page.locator('#jamModal')
    await dialog.getByLabel('Style').selectOption({ label: '12-bar blues' })
    await expect(dialog.getByLabel('Time signature')).toHaveValue('12/8')
    await dialog.getByLabel('Key', { exact: true }).selectOption({ label: 'E' })
    await dialog.locator('#jamTwelveBar').click()
    await expect(dialog.getByLabel('Chord progression')).toHaveValue(
      '| E7 | E7 | E7 | E7 | A7 | A7 | E7 | E7 | B7 | A7 | E7 | B7 |',
    )
    await dialog.locator('#jamCreate').click()
    await expect(dialog).toBeHidden()
    const state = await songState(page)
    expect(state).toMatchObject({ bars: 13, meter: '12/8', loop: [0, 11] })
    expect(await isPlaying(page)).toBe(false)
  })

  test('builds a progression from the key’s chords and the suggestions, and fits a 768 px window', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1024, height: 768 })
    await waitForEditorShell(page)
    // At 1024 px the File group is a menu: File → Jam.
    await page.locator('#fileMenuButton').click()
    await page.locator('#jam-menuitem').click()
    const dialog = page.locator('#jamModal')
    await dialog.getByLabel('Key', { exact: true }).selectOption({ label: 'G' })
    await dialog.getByLabel('Major or minor').selectOption('major')
    const palette = dialog.locator('#jamPalette')
    await expect(palette.getByRole('button')).toHaveText([
      'GI',
      'Amii',
      'Bmiii',
      'CIV',
      'DV',
      'Emvi',
      'F#dimvii°',
    ])
    for (const name of ['G', 'Em', 'C'])
      await palette.getByRole('button', { name: new RegExp(`^${name} `) }).click()
    const field = dialog.getByLabel('Chord progression')
    await expect(field).toHaveValue('G Em C ')

    // Typing a root offers the chords on it, the key's own first.
    await field.press('End')
    await field.pressSequentially('d')
    const suggestions = dialog.locator('#jamSuggestions')
    await expect(suggestions.getByRole('button').first()).toHaveText('D')
    await suggestions.getByRole('button', { name: 'D7', exact: true }).click()
    await expect(field).toHaveValue('G Em C D7 ')
    await expect(suggestions).toBeHidden()
    await expect(dialog.locator('#jamProgressionStatus')).toHaveText(
      '4 bars, 4 chords in 4/4, then an ending bar',
    )

    await dialog.locator('#jamRemoveLast').click()
    await expect(field).toHaveValue('G Em C')

    // Everything, the Create buttons included, is on screen without scrolling.
    await expect(dialog.locator('#jamCreatePlay')).toBeInViewport({ ratio: 1 })
    const body = dialog.locator('.modalBody')
    expect(await body.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1)
  })

  test('adds a band to the song with its chords as one undo step', async ({ page }) => {
    await waitForEditorShell(page, { demo: 'arrangement' })
    const before = await songState(page)
    await openJam(page)
    const dialog = page.locator('#jamModal')
    await dialog.locator('#jamUseSongChords').click()
    const text = await dialog.getByLabel('Chord progression').inputValue()
    expect(text.startsWith('| Am |')).toBe(true)
    await dialog.getByLabel('Add to this song').check()
    await expect(dialog.getByLabel('Time signature')).toBeDisabled()
    for (const part of ['Rhythm Guitar', 'Organ', 'Bass']) await dialog.getByLabel(part).setChecked(false)
    await dialog.getByLabel('Drums').check()
    await dialog.locator('#jamCreate').click()
    await expect(dialog).toBeHidden()

    const after = await songState(page)
    expect(after.tracks).toEqual([...before.tracks, 'Drums'])
    expect(after.bars).toBe(before.bars)
    expect(after.undo).toBe('Add backing tracks')
    await page.keyboard.press('Control+z')
    expect((await songState(page)).tracks).toEqual(before.tracks)
  })
})
