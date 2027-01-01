import { expect, test, type Page } from './test'
import { expectNoAxeViolations } from './axe'
import { waitForEditorShell } from './helpers'

test.use({ viewport: { width: 1400, height: 860 } })

// The step grid of drum tracks (audit Big win 52, part C): several bars, three strokes, triplets,
// painting by dragging, and keeping bars as a groove of one's own.

const SNARE = 38

/** An empty drum track of a few bars, shown, with the step grid open. */
async function openGrid(page: Page) {
  await waitForEditorShell(page)
  await page.evaluate(async () => {
    const { fillDrums } = await import('/src/services/grooves/fillCommands.ts')
    const { DEFAULT_FILL_OPTIONS } = await import('/src/data/grooves/plan.ts')
    const silent = Array.from({ length: 16 }, () => new Map())
    const source = { bar: () => silent, fill: () => silent, intro: () => silent, ending: () => silent }
    fillDrums(source, { first: 0, last: 3 }, { ...DEFAULT_FILL_OPTIONS, crash: false, fillEvery: 0 })
    const { switchTrack } = await import('/src/services/editor/trackLoading.ts')
    switchTrack(1, 0)
    const { DIALOGS, openDialog } = await import('/src/services/dialogs/dialogs.ts')
    await openDialog(DIALOGS.DRUM_GRID, {})
  })
  const dialog = page.locator('#drumGridModal')
  await expect(dialog.locator('.drum-grid-cell').first()).toBeVisible()
  return dialog
}

/** The hits of a drum in the first bars: "bar:tick strength". */
const hitsOf = (page: Page, midi: number) =>
  page.evaluate(async (drum) => {
    const { default: Song } = await import('/src/stores/song.ts')
    const { default: Duration } = await import('/src/utils/duration.ts')
    const { strengthOf } = await import('/src/utils/drumGrid.ts')
    return Song.measures[1].slice(0, 4).flatMap((voices, bar) => {
      let ticks = 0
      return voices[0].flatMap((beat) => {
        const at = Math.round(ticks * 100) / 100
        ticks += Duration.getDurationOfNote(beat, false)
        const note = Array.from(beat.notes ?? []).find((one) => one?.fret === drum)
        return note ? [`${bar}:${at} ${strengthOf(note)}`] : []
      })
    })
  }, midi)

const undoSteps = (page: Page, count: number) =>
  page.evaluate(async (steps) => {
    const { undoHistory } = await import('/src/services/editor/editCommands.ts')
    for (let i = 0; i < steps; i += 1) undoHistory.undo()
  }, count)

test('paints over two bars by dragging, one undo step a stroke', async ({ page }) => {
  const dialog = await openGrid(page)
  await expect(dialog.locator('.drum-grid-title')).toHaveText('Bars 1–2')
  await expectNoAxeViolations(page, '#drumGridModal')
  await expect(dialog.locator('.drum-grid-cell').first()).toBeFocused()
  const cell = (name: string) => dialog.getByRole('gridcell', { name })

  await dialog.getByText('Ghost', { exact: true }).click()
  const from = (await cell('Snare, bar 1, step 14').boundingBox())!
  const to = (await cell('Snare, bar 2, step 2').boundingBox())!
  await page.mouse.move(from.x + 8, from.y + 8)
  await page.mouse.down()
  await page.mouse.move(to.x + 8, to.y + 8, { steps: 3 })
  await page.mouse.up()
  const ghosts = ['0:52 ghost', '0:56 ghost', '0:60 ghost', '1:0 ghost', '1:4 ghost']
  expect(await hitsOf(page, SNARE)).toEqual(ghosts)

  // a press with another stroke changes the hit, the same stroke again takes it out
  await dialog.getByText('Accent', { exact: true }).click()
  await cell('Snare, bar 2, step 1, ghost').click()
  expect((await hitsOf(page, SNARE))[3]).toBe('1:0 accent')
  await cell('Snare, bar 2, step 1, accent').click()
  expect(await hitsOf(page, SNARE)).toEqual(ghosts.filter((hit) => hit !== '1:0 ghost'))

  await undoSteps(page, 2)
  expect(await hitsOf(page, SNARE)).toEqual(ghosts)
  await undoSteps(page, 1)
  expect(await hitsOf(page, SNARE)).toEqual([])
})

test('works with the keyboard alone and writes triplets', async ({ page }) => {
  const dialog = await openGrid(page)
  await dialog.getByLabel('Step length').selectOption('e3')
  await dialog.getByRole('gridcell').first().focus()
  await page.keyboard.press('End')
  await page.keyboard.press('Home')
  const snareRow = await dialog
    .locator('.drum-grid-label')
    .evaluateAll((all) => all.findIndex((one) => one.textContent === 'SD'))
  for (let i = 0; i < snareRow; i += 1) await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('3')
  await page.keyboard.press('Enter')
  expect(await hitsOf(page, SNARE)).toEqual(['0:10.67 accent'])
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Space')
  expect(await hitsOf(page, SNARE)).toEqual(['0:10.67 accent', '0:16 accent'])
  // another pair of bars, and back: the grid shows the step the bars are written in
  await dialog.getByLabel('Next bars').click()
  await expect(dialog.locator('.drum-grid-title')).toHaveText('Bars 3–4')
  await dialog.getByLabel('Previous bars').click()
  await expect(dialog.getByLabel('Step length')).toHaveValue('e3')
})

test('keeps bars as my groove, which fills the song after a reload', async ({ page }) => {
  const dialog = await openGrid(page)
  await dialog.getByRole('gridcell', { name: 'Kick, bar 1, step 1', exact: true }).click()
  await dialog.getByRole('gridcell', { name: 'Snare, bar 2, step 5', exact: true }).click()
  await dialog.getByLabel(/^Save bars/).fill('Two-bar thing')
  await dialog.locator('#drumGridSave').click()
  await expect(dialog).toContainText('“Two-bar thing” is under My grooves')

  await page.reload()
  await openGrid(page)
  await page.locator('#drumGridModal').getByRole('button', { name: 'Grooves…' }).click()
  const grooves = page.locator('#groovesModal')
  await grooves.getByRole('tab', { name: 'My grooves' }).click()
  await expect(grooves.locator('.groove-list__row')).toHaveText(/Two-bar thing/)
  await expectNoAxeViolations(page, '#groovesModal')
  await grooves.getByLabel('Fills', { exact: true }).selectOption('0')
  await grooves.getByLabel(/Whole song/).check()
  await grooves.locator('#groovesFill').click()
  expect(await hitsOf(page, SNARE)).toEqual(['1:16 normal', '3:16 normal'])
  await grooves.locator('#groovesUndo').click()
  expect(await hitsOf(page, SNARE)).toEqual([])

  await grooves.locator('#groovesDelete').click()
  await expect(grooves.locator('.groove-list__row')).toHaveCount(0)
  await page.locator('#notificationAction').click()
  await expect(grooves.locator('.groove-list__row')).toHaveCount(1)
})
