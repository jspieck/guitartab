import { expect, test, type Page } from './test'
import { waitForEditorShell } from './helpers'

// Arrange it for my hands (audit Big win 40): retune keeping the sound, easy version, transpose.

/** Sounding pitches of a track, bar by bar, and the track list. */
async function trackState(page: Page, trackId: number) {
  return page.evaluate(async (id) => {
    const { default: Song } = await import('/src/stores/song.ts')
    const { undoHistory } = await import('/src/services/editor/editCommands.ts')
    const track = Song.tracks[id]
    const pitches = Song.measures[id].map((bar) =>
      bar[0].flatMap((beat) =>
        Array.from(beat.notes ?? [], (note, string) =>
          note && !note.tied ? track.strings[string] + track.capo + note.fret : null,
        ).filter((pitch) => pitch != null),
      ),
    )
    return {
      tuning: track.strings.slice(0, track.numStrings),
      capo: track.capo,
      pitches,
      tracks: Song.tracks.map((entry) => entry.name),
      chords: [
        ...new Set(
          Song.measures[0].flatMap((bar) => bar[0]).flatMap((beat) => (beat.chord ? [beat.chord.name] : [])),
        ),
      ],
      undo: undoHistory.peek()?.label ?? null,
    }
  }, trackId)
}

async function openArrange(page: Page, trackId: number) {
  await page.locator(`#instrumentChange_${trackId}`).click()
  await page.locator('#trackMenuArrange').click()
  await expect(page.locator('#arrangeModal')).toBeVisible()
}

test.describe('arrange', () => {
  test('drop D keeps the sound, undo restores the tuning', async ({ page }) => {
    await waitForEditorShell(page, { demo: 'arrangement' })
    const before = await trackState(page, 0)
    await openArrange(page, 0)
    await page.locator('#arrangeTuning').selectOption('Drop D')
    await expect(page.locator('#arrangeRetunePreview')).toContainText('change')
    await page.locator('#arrangeRetune').click()
    await expect(page.locator('#arrangeModal')).toBeHidden()

    const after = await trackState(page, 0)
    expect(after.tuning[0]).toBe(38)
    expect(after.pitches).toEqual(before.pitches)
    await page.keyboard.press('Control+z')
    const undone = await trackState(page, 0)
    expect(undone.tuning).toEqual(before.tuning)
    expect(undone.pitches).toEqual(before.pitches)
  })

  test('easy version is a new track; transpose with a capo keeps the shapes', async ({ page }) => {
    await waitForEditorShell(page, { demo: 'arrangement' })
    const before = await trackState(page, 0)
    await openArrange(page, 0)
    await page.locator('#arrangeEasy').click()
    await expect(page.locator('#arrangeModal')).toBeHidden()
    const withEasy = await trackState(page, 0)
    expect(withEasy.tracks).toEqual([...before.tracks, `${before.tracks[0]} (easy)`])

    await openArrange(page, 0)
    for (let step = 0; step < 3; step++) await page.locator('#arrangeKeyUp').click()
    await expect(page.locator('#arrangeKeyNames')).toHaveText('C major → Eb major')
    await expect(page.locator('#arrangeKeyCapo')).toHaveValue('3')
    await page.locator('#arrangeTranspose').click()
    await expect(page.locator('#arrangeModal')).toBeHidden()
    const transposed = await trackState(page, 0)
    expect(transposed.capo).toBe(3)
    expect(transposed.chords).toContain('Cm')
    expect(transposed.pitches.flat()).toEqual(before.pitches.flat().map((pitch) => pitch + 3))
  })
})
