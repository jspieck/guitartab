import { expect, test, type CDPSession, type Locator, type Page } from './test'
import { waitForEditorShell, waitForSoundFont } from './helpers'

/** Big win 51 B (the `mobile` project): modes, the song neck, the transport and the sheets. */

async function openPhone(page: Page): Promise<CDPSession> {
  await waitForEditorShell(page, { demo: 'arrangement' })
  await page.getByRole('button', { name: 'Got it' }).tap()
  await expect(page.locator('#songNeck')).toBeVisible()
  return page.context().newCDPSession(page)
}

type Point = { x: number; y: number }

/** A finger's drag through Chrome's touch input. `hold`: ms it rests before it lifts. */
async function drag(cdp: CDPSession, from: Point, to: Point, hold = 120): Promise<void> {
  const send = (type: string, points: Point[]) =>
    cdp.send('Input.dispatchTouchEvent', { type: type as 'touchStart', touchPoints: points })
  await send('touchStart', [from])
  for (let step = 1; step <= 6; step += 1)
    await send('touchMove', [
      { x: from.x + ((to.x - from.x) * step) / 6, y: from.y + ((to.y - from.y) * step) / 6 },
    ])
  await new Promise((resolve) => setTimeout(resolve, hold))
  await send('touchEnd', [])
}

async function centre(locator: Locator): Promise<Point> {
  const box = (await locator.boundingBox())!
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

const loopedBars = (page: Page) =>
  page.evaluate(async () => {
    const { playbackLoopState: loop } = await import('/src/stores/playbackLoopState.ts')
    return loop.active ? [loop.startBlock, loop.endBlock] : null
  })

const cursorBar = (page: Page) =>
  page.evaluate(async () => (await import('/src/stores/selectionState.ts')).selectionState.cursor.blockId)

const volumeOf = (page: Page, track: number) =>
  page.evaluate(
    async (id) => (await import('/src/stores/song.ts')).default.playBackInstrument[id].volume,
    track,
  )

test('a section name loops the section; the capos change the loop', async ({ page }) => {
  const cdp = await openPhone(page)
  const riff = page.locator('.song-neck__section', { hasText: 'Riff' })
  await riff.tap()
  await expect(riff).toHaveAttribute('aria-pressed', 'true')
  await expect.poll(() => loopedBars(page)).toEqual([4, 8])
  expect(await cursorBar(page)).toBe(4)

  // Two bars (frets) to the right.
  const neck = (await page.locator('.song-neck__neck').boundingBox())!
  const end = await centre(page.locator('.song-neck__capo[data-edge="end"]'))
  await drag(cdp, end, { x: end.x + (neck.width / 14) * 2, y: end.y })
  await expect.poll(() => loopedBars(page)).toEqual([4, 10])

  await page.locator('#compactLoop').tap()
  await page.locator('#phoneLoopOff').tap()
  await expect.poll(() => loopedBars(page)).toBeNull()
})

test('a drag along the neck moves through the song, and arrow keys do', async ({ page }) => {
  const cdp = await openPhone(page)
  const neck = (await page.locator('.song-neck__neck').boundingBox())!
  const y = neck.y + neck.height / 2
  await drag(cdp, { x: neck.x + 4, y }, { x: neck.x + (neck.width * 9.5) / 14, y })
  await expect.poll(() => cursorBar(page)).toBe(9)
  const slider = page.getByRole('slider', { name: 'Position in the song' })
  await expect(slider).toHaveAttribute('aria-valuetext', 'Bar 10 of 14, Solo')
  await slider.focus()
  await page.keyboard.press('ArrowRight')
  await expect.poll(() => cursorBar(page)).toBe(10)
  await page.locator('#compactBarBack').tap()
  await expect.poll(() => cursorBar(page)).toBe(9)
})

test('the playhead runs along the neck, and Edit pauses at the beat that played', async ({ page }) => {
  await openPhone(page)
  await waitForSoundFont(page)
  const head = page.locator('.song-neck__playhead')
  const start = (await head.boundingBox())!.x
  await page.locator('#compactPlay').tap()
  await expect(page.locator('#compactPlay')).toHaveAttribute('aria-label', 'Pause')
  await expect.poll(async () => (await head.boundingBox())!.x).toBeGreaterThan(start + 10)
  await page.locator('#phoneMode-edit').tap()
  await expect(page.locator('#songNeck')).toHaveCount(0)
  const playing = await page.evaluate(
    async () => (await import('/src/stores/playbackTransportState.ts')).playbackTransportState.isPlaying,
  )
  expect(playing).toBe(false)
})

test('a sheet opens half, drags to full and is thrown away', async ({ page }) => {
  const cdp = await openPhone(page)
  await page.locator('#compactTracks').tap()
  const sheet = page.locator('#phoneTracksSheet')
  const height = page.viewportSize()!.height
  const top = async () => Math.round(((await sheet.boundingBox())!.y / height) * 100)
  await expect.poll(top).toBe(48)
  const header = async () => {
    const box = (await sheet.locator('.phone-sheet__header').boundingBox())!
    return { x: box.x + box.width / 2, y: box.y + 20 }
  }
  let from = await header()
  await drag(cdp, from, { x: from.x, y: from.y - height * 0.35 })
  await expect.poll(top).toBe(8)
  from = await header()
  await drag(cdp, from, { x: from.x, y: height - 20 }, 0)
  await expect(sheet).toHaveCount(0)
})

test('the tracks sheet mutes, sets the volume as one undo step and reorders', async ({ page }) => {
  const cdp = await openPhone(page)
  await page.locator('#compactTracks').tap()
  const list = page.locator('#phoneTracks')
  const mute = list.getByRole('button', { name: 'Mute Bass' })
  await mute.tap()
  await expect(mute).toHaveAttribute('aria-pressed', 'true')
  await mute.tap()

  const before = await volumeOf(page, 2)
  const slider = list.getByRole('slider', { name: 'Bass: volume' })
  await page.waitForTimeout(400)
  const box = (await slider.boundingBox())!
  await page.touchscreen.tap(box.x + box.width * 0.2, box.y + box.height / 2)
  await expect.poll(() => volumeOf(page, 2)).toBeLessThan(before)

  const order = () => list.locator('> li').evaluateAll((rows) => rows.map((row) => Number(row.dataset.track)))
  expect(await order()).toEqual([0, 1, 2, 3])
  const grip = await centre(list.getByRole('button', { name: /^Move Bass/ }))
  const above = await centre(list.getByRole('button', { name: /^Move Lead Guitar/ }))
  await drag(cdp, grip, { x: above.x, y: above.y - 10 })
  await expect.poll(order).toEqual([0, 2, 1, 3])
  await list.getByRole('button', { name: /^Move Bass/ }).focus()
  await page.keyboard.press('ArrowDown')
  await expect.poll(order).toEqual([0, 1, 2, 3])

  await page.keyboard.press('Escape')
  await page.locator('#phoneMode-edit').tap()
  await page.locator('#compactBar').getByRole('button', { name: 'Undo' }).tap()
  await expect.poll(() => volumeOf(page, 2)).toBe(before)
})

test('the music view names chords in the rows and shows them once on top', async ({ page }) => {
  await openPhone(page)
  await expect(page.locator('.chord-strip__name')).toHaveCount(7)
  await expect(page.locator('.tab-title')).toHaveCount(0)
  await expect(page.locator('.tab-row .diagram-grid')).toHaveCount(0)
  expect(await page.locator('#mainContent').evaluate((main) => main.scrollTop)).toBe(0)

  // Paper (PDF, print, video) keeps the title and the diagrams.
  const paper = await page.evaluate(async () => {
    const { withPaperSheet } = await import('/src/services/compactLayout.ts')
    return withPaperSheet(async () => ({
      titles: document.querySelectorAll('.tab-title').length,
      diagrams: document.querySelectorAll('.tab-row .diagram-grid').length,
      strip: document.querySelectorAll('.chord-strip').length,
    }))
  })
  expect(paper.titles).toBe(1)
  expect(paper.diagrams).toBeGreaterThan(0)
  expect(paper.strip).toBe(0)
  await expect(page.locator('.tab-title')).toHaveCount(0)
})

test('a dialog is pulled down by its title bar', async ({ page }) => {
  const cdp = await openPhone(page)
  await page.locator('#phoneMode-practice').tap()
  await page.locator('#compactTuner').tap()
  const dialog = page.locator('#tunerModal')
  await expect(dialog).toHaveClass(/active/)
  await page.waitForTimeout(400)
  const bar = (await dialog.locator('.modalTopBar').boundingBox())!
  const from = { x: bar.x + bar.width / 2, y: bar.y + 20 }
  await drag(cdp, from, { x: from.x, y: from.y + 40 })
  await expect(dialog).toHaveClass(/active/)
  await drag(cdp, from, { x: from.x, y: from.y + 200 })
  await expect(dialog).not.toHaveClass(/active/)
})

/** Buttons, sliders and inputs of the shell under 44 px, as text. */
const smallTargets = (page: Page) =>
  page.evaluate(() =>
    Array.from(document.querySelectorAll('.phone-ui :is(button, input, [role=slider])'))
      .filter((element) => element.checkVisibility())
      // The neck is played in place; its frets are as wide as the screen allows. A track's name
      // repeats its picture, which is a full target.
      .filter((element) => !element.closest('#touchFretboard') && !element.matches('.phone-track__name'))
      .map((element) => ({ element, box: element.getBoundingClientRect() }))
      .filter(({ box }) => Math.min(box.width, box.height) < 43.9)
      .map(({ element, box }) => `${element.id || element.className} ${box.width}x${box.height}`),
  )

for (const viewport of [
  { width: 390, height: 844 },
  { width: 375, height: 667 },
  { width: 844, height: 390 },
  { width: 667, height: 375 },
]) {
  test(`touch targets are 44 px at ${viewport.width}x${viewport.height}`, async ({ page }) => {
    await page.setViewportSize(viewport)
    await openPhone(page)
    for (const mode of ['play', 'practice', 'edit']) {
      await page.locator(`#phoneMode-${mode}`).tap()
      expect(await smallTargets(page), mode).toEqual([])
    }
    for (const tab of ['effects', 'bar', 'text']) {
      await page.locator(`#touchPadTab-${tab}`).tap()
      expect(await smallTargets(page), tab).toEqual([])
    }
    await page.evaluate(async () => (await import('/src/services/sectionLoops.ts')).loopBars(0, 0))
    await expect(page.locator('#phoneSelectionBar')).toBeVisible()
    expect(await smallTargets(page), 'selection bar').toEqual([])
    await page.locator('#phoneMode-play').tap()
    for (const button of ['#compactTracks', '#compactLoop', '#compactSpeed', '#compactMoreButton']) {
      await page.locator(button).tap()
      await expect(page.locator('.phone-sheet')).toBeVisible()
      expect(await smallTargets(page), button).toEqual([])
      await page.keyboard.press('Escape')
      await expect(page.locator('.phone-sheet')).toHaveCount(0)
    }
  })
}

test.describe('with reduced motion', () => {
  test.use({ contextOptions: { reducedMotion: 'reduce' } })

  test('nothing slides or fades', async ({ page }) => {
    await openPhone(page)
    await page.locator('#compactTracks').tap()
    await expect(page.locator('.phone-sheet')).toBeVisible()
    await page.locator('#phoneTracksSheet').getByRole('button', { name: 'Close' }).tap()
    await expect(page.locator('.phone-sheet')).toHaveCount(0)
    await page.locator('#phoneMode-edit').tap()
    const moving = await page.evaluate(() =>
      Array.from(document.querySelectorAll('.phone-ui, .phone-ui *'))
        .map((element) => getComputedStyle(element))
        .filter((style) => style.animationName !== 'none' || Number.parseFloat(style.transitionDuration) > 0),
    )
    expect(moving).toHaveLength(0)
  })
})
