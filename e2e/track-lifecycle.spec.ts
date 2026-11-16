import { expect, test, type Page } from '@playwright/test'
import { waitForEditorShell, waitForSoundFont } from './helpers'

/**
 * What the user sees of track-bound state (loop, sequencer indicator, playhead, cursor)
 * when the shown track changes: switching, adding and deleting tracks. Bugs this pins: the
 * loop vanished on a track switch, the playhead vanished after switching while playing, the
 * sequencer indicator kept an old row. After every test the editor state must be consistent
 * (`editorStateProblems`, the same check the unit tests run).
 */

async function stateProblems(page: Page): Promise<string[]> {
  return page.evaluate(async () => {
    const { editorStateProblems } = await import('/src/services/editor/editorStateCheck.ts')
    return editorStateProblems()
  })
}

async function currentTrack(page: Page): Promise<number> {
  return page.evaluate(async () => (await import('/src/stores/songState.ts')).songState.currentTrackId)
}

/** Loops bars 1–2 of the shown track (as a drag over them would). */
async function loopBars1To2(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const { default: Song } = await import('/src/stores/song.ts')
    const range = await import('/src/services/editor/rangeSelection.ts')
    const track = Song.currentTrackId
    const voice = Song.currentVoiceId
    range.startRange(track, 1, voice, 0)
    range.extendRange(track, 2, voice, Song.measures[track][2][voice].length - 1)
    range.applyRangeAsLoop()
  })
}

async function loop(page: Page) {
  return page.evaluate(async () =>
    (await import('/src/services/editor/rangeSelection.ts')).currentLoopInterval(),
  )
}

/** A click on a track row's free space in the sequencer (switches tracks like the user does). */
async function clickTrackRow(page: Page, trackId: number): Promise<void> {
  await page
    .locator('#sequencerMenuBody .seqRow:not(.seqRow--master)')
    .nth(trackId)
    .locator('.seqRow__stripe')
    .click()
  await expect.poll(() => currentTrack(page)).toBe(trackId)
}

/** The sequencer's indicator cell sits on the row of `trackId`. */
async function expectIndicatorOnRow(page: Page, trackId: number): Promise<void> {
  const row = page.locator('#sequencerMenuBody .seqRow:not(.seqRow--master)').nth(trackId)
  const cell = page.locator('#indicatorCell')
  await expect(cell).toBeVisible()
  await expect
    .poll(async () => {
      const [rowBox, cellBox] = await Promise.all([row.boundingBox(), cell.boundingBox()])
      return rowBox != null && cellBox != null ? Math.round(cellBox.y - rowBox.y) : null
    })
    .toBe(0)
}

test.describe('track lifecycle', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await waitForEditorShell(page, { demo: 'arrangement' })
  })

  test.afterEach(async ({ page }) => {
    expect(await stateProblems(page)).toEqual([])
  })

  test('the loop stays on (same bars) when switching tracks and back', async ({ page }) => {
    await loopBars1To2(page)
    const before = await loop(page)
    await clickTrackRow(page, 2)
    await expect
      .poll(() => loop(page))
      .toMatchObject({
        trackId: 2,
        startBlock: before!.startBlock,
        startRatio: before!.startRatio,
        endBlock: before!.endBlock,
        endRatio: before!.endRatio,
      })
    await expect(page.locator('.range-selection-overlay').first()).toBeVisible()
    await clickTrackRow(page, 0)
    await expect.poll(() => loop(page)).toMatchObject({ trackId: 0, startBlock: 1, endBlock: 2 })
  })

  test('the sequencer indicator follows the shown track and covers added tracks', async ({ page }) => {
    await expectIndicatorOnRow(page, 0)
    await clickTrackRow(page, 3)
    await expectIndicatorOnRow(page, 3)

    const tracksBefore = await page.locator('#sequencerMenuBody .seqRow:not(.seqRow--master)').count()
    await page.evaluate(async () => {
      const { openDialog, DIALOGS } = await import('/src/services/dialogs/dialogs.ts')
      await openDialog(DIALOGS.ADD_TRACK)
      const { getDialogHandler } = await import('/src/services/dialogs/dialogHandlers.ts')
      const { instrumentList } = await import('/src/data/instrumentData.ts')
      getDialogHandler<{ selectInstrument(choice: string): void }>(DIALOGS.ADD_TRACK.id).selectInstrument(
        Object.keys(instrumentList)[0],
      )
    })
    const rows = page.locator('#sequencerMenuBody .seqRow:not(.seqRow--master)')
    await expect(rows).toHaveCount(tracksBefore + 1)
    // the indicator line reaches down over the new track's row
    await expect
      .poll(async () => {
        const [line, last] = await Promise.all([
          page.locator('#indicator').boundingBox(),
          rows.last().boundingBox(),
        ])
        return line != null && last != null && line.y + line.height >= last.y + last.height - 1
      })
      .toBe(true)
    await clickTrackRow(page, tracksBefore)
    await expectIndicatorOnRow(page, tracksBefore)
  })

  test('deleting a track before the shown one keeps loop, cursor and indicator on the shown track', async ({
    page,
  }) => {
    await clickTrackRow(page, 2)
    await loopBars1To2(page)
    await page.evaluate(async () => {
      const { openDialog, DIALOGS } = await import('/src/services/dialogs/dialogs.ts')
      await openDialog(DIALOGS.DELETE_TRACK, { trackId: 0 })
      const { getDialogHandler } = await import('/src/services/dialogs/dialogHandlers.ts')
      getDialogHandler<{ confirm(): void }>(DIALOGS.DELETE_TRACK.id).confirm()
    })
    await expect.poll(() => currentTrack(page)).toBe(1)
    await expect.poll(() => loop(page)).toMatchObject({ trackId: 1, startBlock: 1, endBlock: 2 })
    await expectIndicatorOnRow(page, 1)
  })

  test('the playhead keeps moving after switching tracks while playing', async ({ page }) => {
    await waitForSoundFont(page)
    await page.evaluate(async () => {
      const { playback } = await import('/src/services/playback/index.ts')
      playback.start()
    })
    const playhead = page.locator('#playBackBarGroup0')
    await expect(playhead).toBeVisible()

    for (const trackId of [2, 1, 3]) {
      await clickTrackRow(page, trackId)
      // visible and moving along the new track's beats
      const first = await playhead.getAttribute('transform')
      await expect(playhead).toBeVisible()
      await expect.poll(() => playhead.getAttribute('transform'), { timeout: 3000 }).not.toBe(first)
    }
    await page.evaluate(async () => {
      const { playback } = await import('/src/services/playback/index.ts')
      playback.stop()
    })
  })
})
