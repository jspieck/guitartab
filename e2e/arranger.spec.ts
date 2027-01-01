import { expect, test, type Page } from './test'
import { waitForEditorShell } from './helpers'
import { expectNoAxeViolations } from './axe'

/** The song's sections as `name:bars`. */
const sections = (page: Page) =>
  page.evaluate(async () => {
    const { default: Song } = await import('/src/stores/song.ts')
    const { songSections } = await import('/src/services/arranger/songSections.ts')
    return songSections(Song.measureMeta).map(
      ({ text, startBlock, endBlock }) => `${text}:${endBlock - startBlock}`,
    )
  })

const undo = (page: Page) => page.keyboard.press('Control+z')
const block = (page: Page, name: string) =>
  page.locator('.seq-section', { has: page.locator('.beatText', { hasText: name }) }).first()

test.describe('section blocks in the sequencer', () => {
  const START = ['Intro:4', 'Riff:5', 'Solo:4', 'Outro:1']

  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await waitForEditorShell(page, { demo: 'arrangement' })
    await expect(page.locator('.seq-section')).toHaveCount(4)
    expect(await sections(page)).toEqual(START)
  })

  test('a block is dragged to another place, with Alt it is copied there; each is one undo step', async ({
    page,
  }) => {
    const drag = async (from: string, to: string, key?: string) => {
      const source = (await block(page, from).boundingBox())!
      const target = (await block(page, to).boundingBox())!
      await page.mouse.move(source.x + source.width * 0.6, source.y + 12)
      await page.mouse.down()
      if (key) await page.keyboard.down(key)
      await page.mouse.move(target.x + 4, target.y + 12, { steps: 4 })
      await expect(page.locator('.seq-section__drop')).toContainText(`${key ? 'Copy' : 'Move'} ${from} here`)
      await page.mouse.up()
      if (key) await page.keyboard.up(key)
    }
    await drag('Solo', 'Intro')
    await expect.poll(() => sections(page)).toEqual(['Solo:4', 'Intro:4', 'Riff:5', 'Outro:1'])
    await undo(page)
    await expect.poll(() => sections(page)).toEqual(START)
    await drag('Intro', 'Solo', 'Alt')
    await expect.poll(() => sections(page)).toEqual(['Intro:4', 'Riff:5', 'Intro:4', 'Solo:4', 'Outro:1'])
    await undo(page)
    await expect.poll(() => sections(page)).toEqual(START)
  })

  test('a click finds its bar although the sequencer is scaled down', async ({ page }) => {
    const grid = (await page.locator('#sequencerMainBody').boundingBox())!
    await page.mouse.click(grid.x + (grid.width * 12.5) / 14, grid.y + 40)
    await expect
      .poll(() =>
        page.evaluate(async () => {
          const { selectionState } = await import('/src/stores/selectionState.ts')
          return selectionState.cursor.blockId
        }),
      )
      .toBe(12)
  })

  test('Escape gives a drag up; the right edge changes the length', async ({ page }) => {
    const riff = (await block(page, 'Riff').boundingBox())!
    await page.mouse.move(riff.x + 60, riff.y + 12)
    await page.mouse.down()
    await page.mouse.move(riff.x - 100, riff.y + 12, { steps: 3 })
    await expect(page.locator('.seq-section__drop')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.locator('.seq-section__drop')).toHaveCount(0)
    await page.mouse.up()
    expect(await sections(page)).toEqual(START)

    const edge = (await block(page, 'Intro').locator('.seq-section__edge').boundingBox())!
    await page.mouse.move(edge.x + 4, edge.y + 12)
    await page.mouse.down()
    await page.mouse.move(edge.x + 4 + 56, edge.y + 12, { steps: 3 })
    await expect(page.locator('.seq-section__drop')).toContainText('6 bars')
    await page.mouse.up()
    await expect.poll(() => sections(page)).toEqual(['Intro:6', 'Riff:5', 'Solo:4', 'Outro:1'])
    await undo(page)
    await expect.poll(() => sections(page)).toEqual(START)
  })

  test('the keyboard moves and resizes a section and keeps its focus', async ({ page }) => {
    await block(page, 'Riff').locator('.beatText').focus()
    await page.keyboard.press('Alt+ArrowRight')
    await expect.poll(() => sections(page)).toEqual(['Intro:4', 'Solo:4', 'Riff:5', 'Outro:1'])
    await expect(block(page, 'Riff').locator('.beatText')).toBeFocused()
    await page.keyboard.press('Alt+ArrowLeft')
    await expect.poll(() => sections(page)).toEqual(START)
    await expect(block(page, 'Riff').locator('.beatText')).toBeFocused()
    await page.keyboard.press('Alt+Shift+ArrowRight')
    await expect.poll(() => sections(page)).toEqual(['Intro:4', 'Riff:6', 'Solo:4', 'Outro:1'])
  })

  test('the menu renames, duplicates and deletes; a right-click opens it', async ({ page }) => {
    const menuOf = async (name: string) => {
      await block(page, name).getByRole('button', { name: 'section menu' }).click()
      await expect(page.getByRole('menu', { name: `Section ${name}` })).toBeVisible()
    }
    await menuOf('Riff')
    await page.locator('#sectionRename').click()
    await page.getByLabel('Name of the section').fill('Verse')
    await page.keyboard.press('Enter')
    await expect.poll(() => sections(page)).toEqual(['Intro:4', 'Verse:5', 'Solo:4', 'Outro:1'])
    await menuOf('Verse')
    await page.locator('#sectionDuplicate').click()
    await expect.poll(() => sections(page)).toEqual(['Intro:4', 'Verse:5', 'Verse:5', 'Solo:4', 'Outro:1'])
    await block(page, 'Intro').click({ button: 'right', position: { x: 60, y: 12 } })
    await page.locator('#sectionDelete').click()
    await expect.poll(() => sections(page)).toEqual(['Verse:5', 'Verse:5', 'Solo:4', 'Outro:1'])
    await page.getByRole('button', { name: 'Undo' }).last().click()
    await expect.poll(() => sections(page)).toHaveLength(5)
  })

  test('copies a section and inserts it behind another one', async ({ page }) => {
    await block(page, 'Intro').getByRole('button', { name: 'section menu' }).click()
    await page.locator('#sectionCopy').click()
    await block(page, 'Solo').getByRole('button', { name: 'section menu' }).click()
    await page.locator('#sectionPaste').click()
    await expect.poll(() => sections(page)).toEqual(['Intro:4', 'Riff:5', 'Solo:4', 'Intro:4', 'Outro:1'])
  })
})

test('a song form lays out an empty song; without sections there are no blocks', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await waitForEditorShell(page)
  await expect(page.locator('#sequencerArrange')).toBeVisible()
  await expect(page.locator('.seq-section')).toHaveCount(0)
  await page.locator('#sequencerArrange').click()
  await page.locator('#arrangeForm-aaba').click()
  // behind the riff, which is the song's start now
  await expect.poll(async () => (await sections(page)).slice(1)).toEqual(['A:8', 'A:8', 'B:8', 'A:8'])
  await expect(page.locator('.seq-section')).toHaveCount(5)
  await undo(page)
  await expect(page.locator('.seq-section')).toHaveCount(0)
})

test.describe('chord line', () => {
  const line = (page: Page) =>
    page.evaluate(async () => {
      const { default: Song } = await import('/src/stores/song.ts')
      const { chordSpans } = await import('/src/utils/chordLine.ts')
      return chordSpans(Song.measureMeta).map(({ name, start, end }) => `${name}:${start / 16}-${end / 16}`)
    })
  const blocks = (page: Page) => page.locator('.chord-block')

  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await waitForEditorShell(page, { demo: 'arrangement' })
    // a song without one has no row until it is asked for
    await expect(page.locator('#sequencerArrange')).toBeVisible()
    await expect(page.locator('#chordRowLabel')).toHaveCount(0)
    await page.locator('#sequencerArrange').click()
    await page.locator('#arrangeChordRow').click()
    await expect(page.locator('.chord-row')).toBeVisible()
  })

  test('writes chords by typing and picking; the tries are one undo step', async ({ page }) => {
    const row = (await page.locator('.chord-row').boundingBox())!
    await page.mouse.click(row.x + (row.width * 2.5) / 14, row.y + 12)
    const picker = page.getByRole('dialog', { name: 'Chord' })
    await picker.getByLabel('Chord name').fill('nonsense')
    await page.keyboard.press('Enter')
    await expect(picker.getByRole('alert')).toBeVisible()
    await picker.getByLabel('Chord name').fill('am')
    await expect(picker.getByRole('button', { name: 'Am7', exact: true })).toBeVisible()
    await page.keyboard.press('Enter')
    await expect.poll(() => line(page)).toEqual(['Am:8-56'])
    await picker.getByRole('button', { name: 'F IV' }).first().click()
    await expect.poll(() => line(page)).toEqual(['F:8-56'])
    await page.keyboard.press('Escape')
    await expect(picker).toHaveCount(0)
    await undo(page)
    await expect.poll(() => line(page)).toEqual([])
  })

  test('fills from the tracks; a chord gets shorter by dragging and with the keyboard', async ({ page }) => {
    await page.locator('#chordRowMenu').click()
    await page.locator('#chordFill').click()
    await expect(blocks(page)).toHaveCount(12)
    expect((await line(page)).slice(0, 3)).toEqual(['Am:0-4', 'Fmaj7:4-8', 'C:8-12'])

    const edge = (await blocks(page).first().locator('.chord-block__edge').boundingBox())!
    await page.mouse.move(edge.x + 3, edge.y + 10)
    await page.mouse.down()
    await page.mouse.move(edge.x + 3 - 13, edge.y + 10, { steps: 3 })
    await page.mouse.up()
    await expect.poll(async () => (await line(page)).slice(0, 2)).toEqual(['Am:0-2', 'Fmaj7:2-8'])
    await expect(page.getByRole('dialog', { name: 'Chord' })).toHaveCount(0)

    await blocks(page).first().focus()
    await page.keyboard.press('Alt+Shift+ArrowRight')
    await expect.poll(async () => (await line(page)).slice(0, 2)).toEqual(['Am:0-3', 'Fmaj7:3-8'])
    await page.keyboard.press('ArrowRight')
    await expect(blocks(page).nth(1)).toBeFocused()
    await page.keyboard.press('Enter')
    const picker = page.getByRole('dialog', { name: 'Chord' })
    await expect(picker).toContainText('Fmaj7')
    await page.keyboard.press('Escape')

    // a click anywhere on a chord in its bar edits it; its beat buttons add one behind it
    for (let i = 0; i < 4; i += 1) await page.locator('#sequencerZoomIn').click()
    const wide = (await blocks(page).nth(2).boundingBox())!
    await page.mouse.click(wide.x + wide.width * 0.7, wide.y + 12)
    await expect(picker.locator('strong')).toHaveText('C')
    await picker.getByRole('button', { name: '3', exact: true }).click()
    await picker.getByLabel('Chord name').fill('G')
    await page.keyboard.press('Enter')
    await expect.poll(async () => (await line(page)).slice(2, 4)).toEqual(['C:8-10', 'G:10-12'])
  })

  test('moves with its section and is there again after a reload', async ({ page }) => {
    await page.locator('#chordRowMenu').click()
    await page.locator('#chordFill').click()
    await expect(blocks(page)).toHaveCount(12)
    await block(page, 'Solo').locator('.beatText').focus()
    await page.keyboard.press('Alt+ArrowLeft')
    await expect.poll(async () => (await line(page))[4]).toBe('Dm:16-20')
    const before = await line(page)
    // the app's own reload (after an update) keeps the song, through the autosave's format
    const loaded = page.waitForEvent('load')
    await page.evaluate(async () => {
      const { reloadKeepingSong } = await import('/src/services/songAutosave.ts')
      setTimeout(() => void reloadKeepingSong())
    })
    await loaded
    await page.waitForSelector('html[data-editor-ready]', { state: 'attached' })
    await expect.poll(() => line(page)).toEqual(before)
    await expect(page.locator('#chordRowLabel')).toBeVisible()
  })
})

test('the blocks, the chord line and their menus are accessible', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await waitForEditorShell(page, { demo: 'arrangement' })
  const checkPopover = async () => {
    await expect(page.locator('.seq-popover')).toBeVisible()
    await expectNoAxeViolations(page, '.seq-popover')
  }
  await page.locator('#sequencerArrange').click()
  await checkPopover()
  await page.locator('#arrangeChordRow').click()
  await page.locator('#chordRowMenu').click()
  await checkPopover()
  await page.locator('#chordFill').click()
  await page.locator('.chord-block').nth(3).click()
  await expect(page.getByRole('dialog', { name: 'Chord' })).toBeVisible()
  await checkPopover()
  await expectNoAxeViolations(page, '#sequencerBar')
  await page.keyboard.press('Escape')
  await block(page, 'Riff').locator('.seq-section__menu').click()
  await checkPopover()
  await page.keyboard.press('Escape')
  await page.evaluate(async () => {
    const { DIALOGS, openDialog } = await import('/src/services/dialogs/dialogs.ts')
    await openDialog(DIALOGS.CHORD_LINE)
  })
  await expect(page.locator('#chordLineModal')).toHaveClass(/active/)
  await expectNoAxeViolations(page, '#chordLineModal')
})

test.describe('arranger view', () => {
  const width = (page: Page) =>
    page.evaluate(async () => (await import('/src/stores/sequencerState.ts')).sequencerState.barWidth)

  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await waitForEditorShell(page, { demo: 'arrangement' })
    await expect(page.locator('#sequencerZoomIn')).toBeVisible()
  })

  test('zooms to single bars with their notes and out to the whole song', async ({ page }) => {
    await expect(page.locator('.note-preview')).toHaveCount(0)
    for (let i = 0; i < 4; i += 1) await page.locator('#sequencerZoomIn').click()
    expect(await width(page)).toBe(120)
    await expect(page.locator('.note-preview')).toBeVisible()
    const drawn = () =>
      page.locator('.note-preview').evaluate((canvas: HTMLCanvasElement) => {
        const { data } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height)
        return data.some((value) => value > 0)
      })
    await expect.poll(drawn).toBe(true)
    // blocks and bars stay on top of each other
    const block4 = (await page.locator('.seq-section').nth(1).boundingBox())!
    const cell4 = (await page.locator('#sequence_0_4').boundingBox())!
    expect(Math.abs(block4.x - cell4.x)).toBeLessThan(1)

    // also from so far out that the sequencer is narrower than the window
    for (let i = 0; i < 9; i += 1) await page.locator('#sequencerZoomOut').click()
    await page.locator('#sequencerArrange').click()
    await page.locator('#arrangeWholeSong').click()
    const fits = await page
      .locator('#sequencerMainBody')
      .evaluate((body) => body.scrollWidth <= body.clientWidth && body.clientWidth > 900)
    expect(fits).toBe(true)
    await page.locator('#sequencerArrange').click()
    await page.locator('#arrangeNormalZoom').click()
    expect(await width(page)).toBe(30)
  })

  test('Ctrl+wheel zooms around the pointer; narrow bars have fewer numbers', async ({ page }) => {
    const body = (await page.locator('#sequencerMainBody').boundingBox())!
    await page.mouse.move(body.x + 200, body.y + 45)
    await page.keyboard.down('Control')
    for (const next of [20, 15, 11, 8, 6]) {
      await page.mouse.wheel(0, 120)
      await expect.poll(() => width(page)).toBe(next)
    }
    await expect(page.locator('#sequencerMain')).toHaveAttribute('data-numbers', '5')
    // the song is narrower than the pointer's place now: the free space zooms too
    await page.mouse.wheel(0, -120)
    await expect.poll(() => width(page)).toBe(8)
    await page.keyboard.up('Control')
  })

  test('a track is switched off for one section, with the keyboard, and back with undo', async ({ page }) => {
    const muted = () =>
      page.evaluate(async () => (await import('/src/stores/song.ts')).default.tracks[2].mutedBars ?? [])
    await block(page, 'Riff').locator('.seq-section__menu').click()
    const bass = page.getByRole('menuitemcheckbox', { name: 'Bass' })
    await expect(bass).toHaveAttribute('aria-checked', 'true')
    await bass.focus()
    await page.keyboard.press('Enter')
    await expect(bass).toHaveAttribute('aria-checked', 'false')
    await expectNoAxeViolations(page, '.seq-popover')
    await page.keyboard.press('Escape')
    expect(await muted()).toEqual([4, 5, 6, 7, 8])
    await expect(page.locator('.seq-mute[data-muted-track="2"]')).toHaveCount(1)
    await undo(page)
    await expect.poll(muted).toEqual([])
    await expect(page.locator('.seq-mute')).toHaveCount(0)
  })
})
