import { expect, test, type CDPSession, type Page } from './test'
import { waitForEditorShell, waitForSoundFont } from './helpers'

/** Editing by touch (Big win 51, phase D): selecting with a finger, the selection bar, the pad's pages. */

async function openEditing(page: Page, demo: 'riff' | 'arrangement' = 'arrangement'): Promise<CDPSession> {
  await waitForEditorShell(page, { demo })
  if (demo === 'arrangement') await page.getByRole('button', { name: 'Got it' }).tap()
  await page.locator('#phoneMode-edit').tap()
  await expect(page.locator('#touchNotePad')).toBeVisible()
  // The gestures come with the pad; the sheet refits to the smaller space.
  await expect
    .poll(() =>
      page.evaluate(async () => (await import('/src/services/touchGestures.ts')).longPressDrag.start != null),
    )
    .toBe(true)
  await page.waitForTimeout(400)
  return page.context().newCDPSession(page)
}

const touch = (cdp: CDPSession, type: 'touchStart' | 'touchMove' | 'touchEnd', x = 0, y = 0) =>
  cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] })

/** The middle of the n-th fret in the tab. */
async function note(page: Page, index: number) {
  const box = (await page.locator('.note-text').nth(index).boundingBox())!
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

async function glide(cdp: CDPSession, from: { x: number; y: number }, to: { x: number; y: number }) {
  for (let step = 1; step <= 6; step += 1)
    await touch(
      cdp,
      'touchMove',
      from.x + ((to.x - from.x) * step) / 6,
      from.y + ((to.y - from.y) * step) / 6,
    )
}

async function holdAndDrag(
  page: Page,
  cdp: CDPSession,
  from: { x: number; y: number },
  to: { x: number; y: number },
) {
  await touch(cdp, 'touchStart', from.x, from.y)
  await page.waitForTimeout(600)
  await glide(cdp, from, to)
  await touch(cdp, 'touchEnd')
}

/** The loop as "bar:beat-bar:beat", or null. */
const loop = (page: Page) =>
  page.evaluate(async () => {
    const range = (await import('/src/services/editor/rangeSelection.ts')).currentLoopInterval()
    return range && `${range.startBlock}:${range.startBeat}-${range.endBlock}:${range.endBeat}`
  })

/** The frets of each beat of a bar, lowest string first. */
const bar = (page: Page, blockId: number) =>
  page.evaluate(async (block) => {
    const { default: Song } = await import('/src/stores/song.ts')
    return Song.measures[Song.currentTrackId][block][0].map((beat) =>
      Array.from(beat.notes, (n) => n?.fret ?? '-').join(''),
    )
  }, blockId)

const cursor = (page: Page) =>
  page.evaluate(async () => {
    const { blockId, beatId } = (await import('/src/stores/selectionState.ts')).selectionState.cursor
    return [blockId, beatId]
  })

const scrollTop = (page: Page) => page.locator('#mainContent').evaluate((main) => main.scrollTop)

test('hold and drag selects, the handles change it, a tap ends it', async ({ page }) => {
  const cdp = await openEditing(page)
  const before = await scrollTop(page)
  const from = await note(page, 2)
  // Down into the next bar: a touch that moves like this would scroll without the hold.
  const below = await page.locator('.string-click-area').nth(8).boundingBox()
  await holdAndDrag(page, cdp, from, { x: from.x + 60, y: below!.y + 4 })
  expect(await scrollTop(page)).toBe(before)
  await expect.poll(() => loop(page)).toMatch(/^0:1-1:[1-9]$/)
  const selected = (await loop(page))!
  await expect(page.locator('#phoneSelectionBar')).toBeVisible()
  await expect(page.locator('.phone-hold')).toHaveCount(0)

  // The end handle, by its flag, back into the first bar.
  const handle = (await page.locator('.loop-handle--end .loop-handle__grip').boundingBox())!
  expect(handle.width).toBeGreaterThanOrEqual(43)
  const grip = { x: handle.x + handle.width / 2, y: handle.y + 24 }
  await touch(cdp, 'touchStart', grip.x, grip.y)
  await glide(cdp, grip, { x: grip.x, y: from.y })
  await touch(cdp, 'touchEnd')
  await expect.poll(() => loop(page)).toMatch(/^0:1-0:\d$/)
  expect(await loop(page)).not.toBe(selected)

  await page.touchscreen.tap(from.x, from.y)
  await expect.poll(() => loop(page)).toBeNull()
  await expect(page.locator('#phoneSelectionBar')).toHaveCount(0)
})

test('dragging to the edge scrolls on', async ({ page }) => {
  const cdp = await openEditing(page)
  const from = await note(page, 2)
  const main = (await page.locator('#mainContent').boundingBox())!
  await touch(cdp, 'touchStart', from.x, from.y)
  await page.waitForTimeout(600)
  await glide(cdp, from, { x: from.x, y: main.y + main.height - 10 })
  await expect.poll(() => scrollTop(page)).toBeGreaterThan(250)
  await touch(cdp, 'touchEnd')
  await expect.poll(async () => Number((await loop(page))?.split('-')[1].split(':')[0])).toBeGreaterThan(3)
  const at = await scrollTop(page)
  await page.waitForTimeout(200)
  expect(await scrollTop(page)).toBe(at)
})

test('a hold that doesn’t move opens the note menu', async ({ page }) => {
  const cdp = await openEditing(page)
  const at = await note(page, 2)
  await touch(cdp, 'touchStart', at.x, at.y)
  await expect(page.locator('.phone-hold')).toBeVisible()
  await touch(cdp, 'touchEnd')
  await expect(page.locator('#noteMenu')).toBeVisible()
  await expect(page.locator('.phone-hold')).toHaveCount(0)
  expect(await loop(page)).toBeNull()
})

test('copy, paste elsewhere, shift the pitch, delete, undo', async ({ page }) => {
  await openEditing(page)
  await page.evaluate(async () => (await import('/src/services/sectionLoops.ts')).loopBars(0, 0))
  const selectionBar = page.locator('#phoneSelectionBar')
  const key = (id: string) => selectionBar.locator(`[data-selection="${id}"]`)
  const [first, second] = [await bar(page, 0), await bar(page, 1)]
  expect(second).not.toEqual(first)

  // Nothing was copied yet.
  await expect(key('pasteRange')).toHaveCount(0)
  await key('copyRange').tap()
  await expect(key('pasteRange')).toBeVisible()
  await key('clear').tap()
  await expect(key('pasteAsBars')).toBeVisible()
  await page.evaluate(async () => {
    const { typedEventBus } = await import('/src/utils/typedEventBus.ts')
    const { selectionState } = await import('/src/stores/selectionState.ts')
    typedEventBus.emit('navigation.setClickedPos', { ...selectionState.cursor, blockId: 1, beatId: 0 })
  })
  await key('pasteRange').tap()
  await expect.poll(() => bar(page, 1)).toEqual(first)
  await key('close').tap()
  await expect(selectionBar).toHaveCount(0)

  await page.evaluate(async () => (await import('/src/services/sectionLoops.ts')).loopBars(1, 1))
  await key('transpose').tap()
  await key('transposeUp').tap()
  await expect.poll(() => bar(page, 1)).not.toEqual(first)
  await key('transposeDown').tap()
  await expect.poll(() => bar(page, 1)).toEqual(first)
  await key('back').tap()
  await key('deleteNote').tap()
  await expect.poll(async () => (await bar(page, 1)).join('').replace(/-/g, '')).toBe('')
  await page.locator('#compactBar').getByRole('button', { name: 'Undo' }).tap()
  await expect.poll(() => bar(page, 1)).toEqual(first)
  expect(await bar(page, 0)).toEqual(first)
})

test('Loop plays the selection', async ({ page }) => {
  await openEditing(page)
  await waitForSoundFont(page)
  await page.evaluate(async () => (await import('/src/services/sectionLoops.ts')).loopBars(2, 2))
  await page.locator('[data-selection="loop"]').tap()
  await expect(page.locator('#phoneMode-play')).toHaveAttribute('aria-current', 'true')
  const playedBar = () =>
    page.evaluate(async () => {
      const { playbackTransportState } = await import('/src/stores/playbackTransportState.ts')
      return playbackTransportState.isPlaying ? playbackTransportState.blockId : null
    })
  // From the selection on: the first bar that plays is the looped one, not the song's start.
  await expect.poll(playedBar).not.toBeNull()
  expect(await playedBar()).toBe(2)
  await page.waitForTimeout(2600)
  expect(await playedBar()).toBe(2)
})

test('the pages set effects, bars and text; the pad folds to one row', async ({ page }) => {
  await openEditing(page)
  const pad = page.locator('#touchNotePad')
  const at = await note(page, 1)
  await page.touchscreen.tap(at.x, at.y)

  await page.locator('#touchPadTab-effects').tap()
  const palmMute = pad.locator('[data-action="palmMute"]')
  await palmMute.tap()
  await expect(palmMute).toHaveAttribute('aria-pressed', 'true')

  await page.locator('#touchPadTab-bar').tap()
  const bars = () =>
    page.evaluate(async () => (await import('/src/stores/song.ts')).default.measureMeta.length)
  const before = await bars()
  await pad.locator('[data-action="addMeasure"]').tap()
  await expect.poll(bars).toBe(before + 1)

  await page.locator('#touchPadTab-text').tap()
  await pad.locator('[data-action="addLyrics"]').tap()
  await expect(page.locator('#lyricsEntryField')).toBeFocused()

  const height = async () => (await page.locator('#mainContent').boundingBox())!.height
  const open = await height()
  await page.locator('#touchPadCollapse').tap()
  await expect(page.locator('#touchPadPanel')).toHaveCount(0)
  expect(await height()).toBeGreaterThan(open + 100)
  await page.locator('#touchPadTab-notes').tap()
  await expect(pad.locator('[data-fret="3"]')).toBeVisible()
})

test('the voice key switches voices; moving on after each note is a choice that stays', async ({ page }) => {
  await openEditing(page, 'riff')
  const pad = page.locator('#touchNotePad')
  const start = await cursor(page)
  await pad.locator('[data-fret="5"]').tap()
  expect(await cursor(page)).toEqual(start)

  await pad.locator('[data-action="autoAdvance"]').tap()
  await pad.locator('[data-fret="7"]').tap()
  await expect.poll(() => cursor(page)).toEqual([start[0], start[1] + 1])
  await pad.locator('[data-action="makeRest"]').tap()
  await expect.poll(() => cursor(page)).toEqual([start[0], start[1] + 2])
  expect((await bar(page, 0)).slice(0, 2)).toEqual([
    expect.stringMatching(/^7/),
    expect.stringMatching(/^-*$/),
  ])

  await page.locator('#touchVoice').tap()
  await expect(page.locator('#touchVoice')).toHaveText(/2/)
  await page.locator('#touchVoice').tap()
  await expect(page.locator('#touchVoice')).toHaveText(/1/)

  page.on('dialog', (dialog) => void dialog.accept())
  await page.reload()
  // The next visit starts on the start screen.
  await page.locator('#homeNewSong').tap()
  await page.locator('#phoneMode-edit').tap()
  await expect(pad.locator('[data-action="autoAdvance"]')).toHaveAttribute('aria-pressed', 'true')
})

test('a tapped note sounds while editing, and only then', async ({ page }) => {
  await openEditing(page)
  await waitForSoundFont(page)
  await page.evaluate(async () => {
    const { samplePlayer } = await import('/src/services/audio/samplePlayer.ts')
    const frets: number[] = []
    Object.assign(window, { frets })
    const play = samplePlayer.playFret.bind(samplePlayer)
    samplePlayer.playFret = (...args: Parameters<typeof play>) => {
      frets.push(args[3])
      return play(...args)
    }
  })
  const frets = () => page.evaluate(() => (window as unknown as { frets: number[] }).frets)
  const at = await note(page, 2)
  const fret = Number(await page.locator('.note-text').nth(2).textContent())
  await page.touchscreen.tap(at.x, at.y)
  await expect.poll(frets).toEqual([fret])
  await page.locator('#phoneMode-practice').tap()
  await page.waitForTimeout(500)
  const later = await note(page, 2)
  await page.touchscreen.tap(later.x, later.y)
  await page.waitForTimeout(300)
  expect(await frets()).toEqual([fret])
})
