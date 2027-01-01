import { expect, test } from './test'
import { waitForEditorShell } from './helpers'

// The sequencer's track column: one row layout for the master and every track.
test.describe('sequencer track column', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await waitForEditorShell(page, { demo: 'arrangement' })
  })

  test('every track row has mute, solo and volume; the effect columns add its own Amp, EQ and Comp', async ({
    page,
  }) => {
    const names = await page.evaluate(async () => {
      const { default: Song } = await import('/src/stores/song.ts')
      return Song.tracks.map((track, i) => track.name?.trim() || `Track ${i + 1}`)
    })
    const column = page.locator('#sequencerSideBar')
    for (const name of names) {
      await expect(column.getByRole('button', { name: `Mute ${name}` })).toBeVisible()
      await expect(column.getByRole('button', { name: `Solo ${name}` })).toBeVisible()
      await expect(column.getByRole('slider', { name: `${name} volume` })).toBeVisible()
    }
    // the effects are out of the way until their columns are shown
    await expect(column.getByRole('button', { name: /^(Amp of|EQ:|Comp:)/ })).toHaveCount(0)
    await page.locator('#sequencerEffects').click()
    for (const name of names) {
      await expect(column.getByRole('button', { name: `Amp of ${name}` })).toBeVisible()
      await expect(column.getByRole('button', { name: `EQ: equalizer of ${name}` })).toBeVisible()
      await expect(column.getByRole('button', { name: `Comp: compressor of ${name}` })).toBeVisible()
    }
    await expect(column.getByRole('slider', { name: 'Master volume' })).toBeVisible()

    // a track's EQ opens the shared panel on that track; the master's EQ switches it over
    const name = names[1]
    await column.getByRole('button', { name: `EQ: equalizer of ${name}` }).click()
    await expect(page.locator('#equalizerModal')).toHaveClass(/active/)
    await expect(page.locator('#equalizerModal .modalTopBarLabel')).toContainText(name)
    await column.getByRole('button', { name: 'EQ: master equalizer' }).click()
    await expect(page.locator('#equalizerModal .modalTopBarLabel')).not.toContainText(name)
    await column.getByRole('button', { name: 'EQ: master equalizer' }).click()
    await expect(page.locator('#equalizerModal')).not.toHaveClass(/active/)
  })

  test('a click on a row selects its track', async ({ page }) => {
    const row = page.locator('#sequencerMenuBody .seqRow').nth(3)
    // the colour stripe is row background, not a control
    await row.locator('.seqRow__stripe').click()
    await expect(row).toHaveClass(/seqRow--active/)
    await expect
      .poll(() =>
        page.evaluate(async () => {
          const { songState } = await import('/src/stores/songState.ts')
          return songState.currentTrackId
        }),
      )
      .toBe(2)
  })

  test('the effect columns add pan, reverb and chorus in the same row; columns line up; the choice is kept', async ({
    page,
  }) => {
    const column = page.locator('#sequencerSideBar')
    await expect(column.getByRole('slider', { name: /pan$/ })).toHaveCount(0)
    // the button stays under the mouse, and the panel doesn't move
    const places = () =>
      page.evaluate(() =>
        ['sequencerEffects', 'sequencerWrapper'].map((id) => {
          const { x, y } = document.getElementById(id)!.getBoundingClientRect()
          return [x, y]
        }),
      )
    const before = await places()
    await page.locator('#sequencerEffects').click()
    await expect(page.locator('#sequencerEffects')).toHaveAttribute('aria-pressed', 'true')
    expect(await places()).toEqual(before)
    const trackCount = await page.locator('#sequencerMenuBody .seqRow:not(.seqRow--master)').count()
    await expect(column.getByRole('slider', { name: /pan$/ })).toHaveCount(trackCount)
    await expect(column.getByRole('slider', { name: /reverb$/ })).toHaveCount(trackCount)

    // one line per track, as tall as its row in the bar grid; faders, EQ and menus share their x
    const rows = await page.evaluate(() => {
      const left = (row: Element, selector: string) =>
        Math.round(row.querySelector(selector)?.getBoundingClientRect().left ?? -1)
      const all = [...document.querySelectorAll<HTMLElement>('#sequencerMenuBody .seqRow')]
      return {
        heights: all.map((r) => r.offsetHeight),
        grid: [...document.querySelectorAll<HTMLElement>('#sequencerMainBody .seqGridRow')].map(
          (r) => r.offsetHeight,
        ),
        faders: all.map((r) => left(r, '.volumeFader')),
        eq: all.map((r) => left(r, '.seqFx:nth-last-child(2)')),
        menus: all.map((r) => left(r, '.seqRow__menu')),
      }
    })
    expect(rows.heights.every((h) => h === 30)).toBe(true)
    expect(rows.grid.every((h) => h === 30)).toBe(true)
    for (const xs of [rows.faders, rows.eq, rows.menus]) expect(new Set(xs).size).toBe(1)

    await page.reload()
    await page.waitForSelector('html[data-editor-ready]', { state: 'attached' })
    await expect(page.locator('#sequencerEffects')).toHaveAttribute('aria-pressed', 'true')
  })

  test('dragging the top edge resizes the sequencer, and the height is kept', async ({ page }) => {
    const body = page.locator('#sequencerMainBody')
    const before = (await body.boundingBox())!.height
    const handle = (await page.locator('.seqResizeHandle').boundingBox())!
    await page.mouse.move(handle.x + 100, handle.y + 2)
    await page.mouse.down()
    await page.mouse.move(handle.x + 100, handle.y - 120, { steps: 4 })
    await page.mouse.up()
    // the demo's rows end before the new height; the column and grid get the room for more
    const maxHeight = await page.evaluate(
      () => getComputedStyle(document.getElementById('sequencerMainBody')!).maxHeight,
    )
    expect(parseFloat(maxHeight)).toBeGreaterThan(before)
    await page.reload()
    await page.waitForSelector('html[data-editor-ready]', { state: 'attached' })
    // The sequencer can mount just after the editor is ready (startup got faster, HANDOVER 3.59).
    await page.waitForSelector('#sequencerMainBody')
    await expect
      .poll(() =>
        page.evaluate(() => getComputedStyle(document.getElementById('sequencerMainBody')!).maxHeight),
      )
      .toBe(maxHeight)
  })
})
