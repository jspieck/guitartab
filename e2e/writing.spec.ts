import { expect, test, type Page } from './test'
import { waitForEditorShell } from './helpers'

// Writing helpers (audit Big win 44): harmony, bass line, scales on the neck, next chords.

/** Notes per voice of a track, and the track names. */
async function songState(page: Page, trackId: number) {
  return page.evaluate(async (id) => {
    const { default: Song } = await import('/src/stores/song.ts')
    const count = (voiceId: number) =>
      Song.measures[id].reduce(
        (sum, bar) =>
          sum + bar[voiceId].filter((beat) => Array.from(beat.notes ?? []).some((note) => note)).length,
        0,
      )
    return { voice1: count(0), voice2: count(1), tracks: Song.tracks.map((track) => track.name) }
  }, trackId)
}

test.describe('writing helpers', () => {
  test('harmony into voice 2 from the track menu, undo, then a bass line', async ({ page }) => {
    await waitForEditorShell(page, { demo: 'arrangement' })
    const before = await songState(page, 1)
    expect(before.voice2).toBe(0)
    await page.locator('#instrumentChange_1').click()
    await page.locator('#trackMenuWriting').click()
    await expect(page.locator('#writingModal')).toBeVisible()
    await expect(page.locator('#writingTrack')).toHaveValue('1')
    await page.locator('#writingHarmonize').click()
    await expect(page.locator('#writingModal')).toBeHidden()
    await expect.poll(async () => (await songState(page, 1)).voice2).toBeGreaterThan(20)

    await page.keyboard.press('Control+z')
    await expect.poll(async () => (await songState(page, 1)).voice2).toBe(0)

    await page.locator('#instrumentChange_1').click()
    await page.locator('#trackMenuWriting').click()
    await page.locator('#writingBass-walking').check()
    await page.locator('#writingBass').click()
    await expect(page.locator('#writingModal')).toBeHidden()
    await expect
      .poll(async () => (await songState(page, 0)).tracks)
      .toEqual([...before.tracks, 'Bass (walking)'])
  })

  test('the neck shows the key’s scale; a dot enters its note', async ({ page }) => {
    await waitForEditorShell(page, { demo: 'arrangement' })
    await page.evaluate(async () => {
      const { setDockInstrument } = await import('/src/stores/practiceDockState.ts')
      setDockInstrument('guitar')
    })
    const picker = page.locator('#practiceDock').getByLabel('Scale on the neck')
    await picker.selectOption('pentatonic')
    await expect(page.locator('#practiceDock .scaleOverlayPicker__label')).toHaveText('C major pentatonic')
    await page.evaluate(async () => {
      const { selectionState } = await import('/src/stores/selectionState.ts')
      selectionState.cursor = { trackId: 0, voiceId: 0, blockId: 1, beatId: 2, string: 0 }
      selectionState.hasExplicitSelection = true
    })
    // on the high E string: A at fret 5, G at fret 3 (C D E G A)
    await expect(page.locator('#practiceDock [aria-label="Enter A: string 1, fret 5"]')).toHaveCount(1)
    await page.locator('#practiceDock [aria-label="Enter G: string 1, fret 3"]').click()
    await expect
      .poll(() =>
        page.evaluate(async () => {
          const { default: Song } = await import('/src/stores/song.ts')
          return Song.measures[0][1][0][2].notes[5]?.fret ?? null
        }),
      )
      .toBe(3)

    await picker.selectOption('arpeggio')
    await expect(page.locator('#practiceDock .scaleOverlayPicker__label')).toHaveText('Fmaj7 arpeggio')
  })

  test('the chord dialog suggests what comes next', async ({ page }) => {
    await waitForEditorShell(page, { demo: 'arrangement' })
    await page.evaluate(async () => {
      const { DIALOGS, openDialog } = await import('/src/services/dialogs/dialogs.ts')
      await openDialog(DIALOGS.ADD_CHORD, { trackId: 0, blockId: 2, voiceId: 0, beatId: 0 })
    })
    const suggestions = page.locator('#addChordModal .chord-suggestions')
    await expect(suggestions).toContainText('After Fmaj7 in C major')
    await suggestions.getByRole('button', { name: /^Dm/ }).click()
    await expect(page.locator('#chordNameInput')).toHaveValue('Dm')
    await expect(page.locator('#chordRootSelect')).toHaveValue('D')
  })
})
