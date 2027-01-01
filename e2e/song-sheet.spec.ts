import { expect, test, type Page } from './test'
import { expectNoAxeViolations } from './axe'
import { runFromMenu, waitForEditorShell } from './helpers'

// Chord sheets and ChordPro (audit Big win 41): pasting, the song sheet, its downloads.

const SHEET = `Morning Road - The Testers

[Verse 1]
G                C
Walking down the morning road
    D            Em
The sun is on my shoulder

[Chorus]
C       G         D
Sing it out, sing it loud
`

const shownChords = (page: Page) => page.locator('#songSheetModal .song-sheet__chord').allTextContents()

async function songChords(page: Page) {
  return page.evaluate(async () => {
    const { default: Song } = await import('/src/stores/song.ts')
    return {
      title: Song.songDescription.title,
      chords: Song.measures[0]
        .flatMap((bar) => bar[0])
        .flatMap((beat) => (beat.chord ? [beat.chord.name] : [])),
      slash: Song.measures[0].every((bar) => bar[0].every((beat) => beat.slash)),
    }
  })
}

test.describe('song sheet', () => {
  test('pastes a chord sheet, opens it as a song, transposes, sets a capo and downloads it', async ({
    page,
  }) => {
    await waitForEditorShell(page)
    page.on('dialog', (dialog) => void dialog.accept())
    // Tools → Chords and lyrics, then its tab for pasting.
    await runFromMenu(page, 'songSheet')
    await page.locator('#songSheetTabPaste').click()
    const dialog = page.locator('#songSheetModal')
    await expect(dialog).toBeVisible()
    await expectNoAxeViolations(page, '#songSheetModal')

    await expect(dialog.locator('#songSheetOpen')).toBeDisabled()
    await dialog.getByLabel('Chord sheet text').fill(SHEET)
    await expect(dialog.locator('#songSheetStatus')).toHaveText(
      'Chords over lyrics. “Morning Road”: 2 sections, 3 lines, 4 chords.',
    )
    await dialog.locator('#songSheetOpen').click()

    // The song: one strummed slash track with the chords; the sheet opens on it.
    await expect
      .poll(() => songChords(page))
      .toEqual({
        title: 'Morning Road',
        chords: ['G', 'C', 'D', 'Em', 'C', 'G', 'D'],
        slash: true,
      })
    await expect(dialog.locator('#songSheetTabView')).toHaveAttribute('aria-selected', 'true')
    await expect(dialog.locator('.song-sheet__title')).toHaveText('Morning Road')
    await expect(dialog.locator('.song-sheet__diagram')).toHaveCount(4)
    const chorusWords = dialog.locator('.is-chorus .song-sheet__words')
    expect((await chorusWords.allTextContents()).join('')).toBe('Sing it out, sing it loud')
    await expectNoAxeViolations(page, '#songSheetModal')

    // Up three semitones: flats for B♭; the easiest capo brings the open shapes back.
    for (let i = 0; i < 3; i += 1) await dialog.locator('#songSheetUp').click()
    await expect(dialog.locator('#songSheetTranspose')).toHaveText('+3')
    expect(await shownChords(page)).toEqual(['Bb', 'Eb', 'F', 'Gm', 'Eb', 'Bb', 'F'])
    await dialog.locator('#songSheetSuggestCapo').click()
    await expect(dialog.getByLabel('Capo')).toHaveValue('3')
    expect(await shownChords(page)).toEqual(['G', 'C', 'D', 'Em', 'C', 'G', 'D'])
    await expect(dialog.locator('.song-sheet__info')).toContainText('Capo 3')

    const [cho] = await Promise.all([
      page.waitForEvent('download'),
      dialog.locator('#songSheetChordPro').click(),
    ])
    expect(cho.suggestedFilename()).toBe('Morning Road.cho')
    const text = await (
      await cho.createReadStream()
    )
      .toArray()
      .then((parts) => Buffer.concat(parts).toString())
    expect(text).toContain('{capo: 3}')
    expect(text).toContain('[G]Walking down the [C]morning road')

    const [pdf] = await Promise.all([page.waitForEvent('download'), dialog.locator('#songSheetPdf').click()])
    expect(pdf.suggestedFilename()).toBe('Morning Road.pdf')
  })

  test('auto-scroll moves the sheet and stops; a song without chords says so', async ({ page }) => {
    await waitForEditorShell(page)
    await page.evaluate(async () => {
      const { openDialog, DIALOGS } = await import('/src/services/dialogs/dialogs.ts')
      await openDialog(DIALOGS.SONG_SHEET, { mode: 'sheet' })
    })
    const dialog = page.locator('#songSheetModal')
    await expect(dialog.locator('.song-sheet__empty')).toContainText('no chord names or lyrics yet')
    await expect(dialog.locator('#songSheetPdf')).toBeDisabled()

    // A long sheet, opened as a file (.cho through the import path).
    const long = Array.from({ length: 60 }, (_, i) => `[Am]Line ${i} of the [F]song`).join('\n')
    await page.locator('#songFileInput').setInputFiles({
      name: 'long.cho',
      mimeType: 'text/plain',
      buffer: Buffer.from(`{title: Long}\n${long}`),
    })
    await expect.poll(async () => (await songChords(page)).title).toBe('Long')
    await page.evaluate(async () => {
      const { openDialog, DIALOGS } = await import('/src/services/dialogs/dialogs.ts')
      await openDialog(DIALOGS.SONG_SHEET, { mode: 'sheet' })
    })
    await dialog.locator('#songSheetSpeed').fill('80')
    await dialog.locator('#songSheetScroll').click()
    await expect(dialog.locator('#songSheetScroll')).toHaveAttribute('aria-pressed', 'true')
    await expect
      .poll(() => dialog.locator('.song-sheet__page').evaluate((el) => el.scrollTop))
      .toBeGreaterThan(20)
    await dialog.locator('#songSheetScroll').click()
    await expect(dialog.locator('#songSheetScroll')).toHaveAttribute('aria-pressed', 'false')
  })
})
