import { expect, test, type Page } from './test'
import { waitForEditorShell } from './helpers'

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
