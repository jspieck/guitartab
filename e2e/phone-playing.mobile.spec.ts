import { expect, test, type Page } from './test'
import { waitForEditorShell, waitForSoundFont } from './helpers'

/** Big win 51 C (the `mobile` project): what the phone does while the song plays. */

const SIDEWAYS = { width: 844, height: 390 }

async function openPhone(page: Page, viewport = { width: 390, height: 844 }): Promise<void> {
  await page.setViewportSize(viewport)
  await page.addInitScript(() => {
    // Counts the locks held; headless Chromium may refuse real ones.
    const locks = { held: 0 }
    Object.assign(window, { __locks: locks })
    Object.defineProperty(navigator, 'wakeLock', {
      value: {
        request: async () => {
          locks.held += 1
          const lock = {
            released: false,
            release: async () => {
              if (!lock.released) locks.held -= 1
              lock.released = true
            },
          }
          return lock
        },
      },
    })
  })
  await waitForEditorShell(page, { demo: 'arrangement' })
  await page.getByRole('button', { name: 'Got it' }).tap()
  await waitForSoundFont(page)
}

const isPlaying = (page: Page) =>
  page.evaluate(
    async () => (await import('/src/stores/playbackTransportState.ts')).playbackTransportState.isPlaying,
  )
const playedBar = (page: Page) =>
  page.evaluate(async () => (await import('/src/services/playback/index.ts')).default.songPosition().blockId)
const jumpTo = (page: Page, bar: number) =>
  page.evaluate(async (to) => (await import('/src/services/phoneTransport.ts')).goToBar(to), bar)
const tabShare = (page: Page) =>
  page.evaluate(() => document.querySelector('#mainContent')!.clientHeight / window.innerHeight)
const sheetWidth = (page: Page) => page.locator('.tab-svg').getAttribute('width')

test('the bars go while the song plays; a tap brings them back without moving the song', async ({ page }) => {
  await openPhone(page)
  await page.locator('#compactPlay').tap()
  await expect(page.locator('#content')).toHaveClass(/phone-reading/, { timeout: 8000 })
  await expect(page.locator('#phoneMode-play')).toBeHidden()
  await expect(page.locator('#compactMoreButton')).toBeHidden()
  await expect.poll(() => tabShare(page)).toBeGreaterThan(0.9)
  await expect(page.locator('#compactPlay')).toHaveCount(1)

  // On a string of the first bar: with the bars shown that would play from there.
  await jumpTo(page, 6)
  await page.waitForTimeout(700)
  await page.locator('#mainContent').tap({ position: { x: 200, y: 300 } })
  await expect(page.locator('#phoneMode-play')).toBeVisible()
  expect(await isPlaying(page)).toBe(true)
  expect(await playedBar(page)).toBeGreaterThanOrEqual(6)

  await expect(page.locator('#content')).toHaveClass(/phone-reading/, { timeout: 8000 })
  await page.locator('#compactPlay').tap()
  await expect(page.locator('#phoneMode-play')).toBeVisible()
  expect(await isPlaying(page)).toBe(false)
})

test('the playing row stays in the upper third', async ({ page }) => {
  await openPhone(page)
  await page.locator('#compactPlay').tap()
  await expect(page.locator('#content')).toHaveClass(/phone-reading/, { timeout: 8000 })
  for (const bar of [5, 8]) {
    await jumpTo(page, bar)
    await page.waitForTimeout(800)
    const place = await page.evaluate(() => {
      const view = document.querySelector('#mainContent')!.getBoundingClientRect()
      const head = document.querySelector('#playBackBarGroup0 > *')
      const box = head?.getBoundingClientRect()
      return box == null ? null : (box.top + box.height / 2 - view.top) / view.height
    })
    expect(place).not.toBeNull()
    expect(place!).toBeGreaterThan(0)
    expect(place!).toBeLessThan(0.36)
  }
})

test('sideways the music has the whole height and keeps its width', async ({ page }) => {
  await openPhone(page, SIDEWAYS)
  await page.locator('#phoneMode-practice').tap()
  await page.waitForTimeout(400)
  const width = await sheetWidth(page)
  await page.locator('#compactPlay').tap()
  await expect(page.locator('#content')).toHaveClass(/phone-reading/, { timeout: 8000 })
  await expect.poll(() => tabShare(page)).toBeGreaterThan(0.98)
  await expect(page.locator('#compactPlay')).toBeVisible()
  await expect(page.locator('#practiceDeck')).toBeVisible()
  await page.evaluate(async () => {
    ;(await import('/src/stores/practiceDockState.ts')).setDockInstrument('guitar')
  })
  await expect(page.locator('.practiceDock__neck')).toBeVisible()
  await expect(page.locator('.practiceDock__bar')).toBeHidden()
  await expect.poll(() => tabShare(page)).toBeGreaterThan(0.7)
  await page.waitForTimeout(400)
  expect(await sheetWidth(page)).toBe(width)
})

test('the screen stays on and the lock screen knows the song, while it plays', async ({ page }) => {
  await openPhone(page)
  const state = () =>
    page.evaluate(() => ({
      held: (window as unknown as { __locks: { held: number } }).__locks.held,
      title: navigator.mediaSession.metadata?.title,
      playing: navigator.mediaSession.playbackState,
    }))
  await page.locator('#compactPlay').tap()
  await expect.poll(state).toEqual({ held: 1, title: 'Open Road', playing: 'playing' })
  await page.locator('#compactPlay').tap()
  await expect.poll(state).toEqual({ held: 0, title: 'Open Road', playing: 'paused' })
})

test('the neck in the dock zooms with its button and two fingers, and follows the hand', async ({ page }) => {
  await openPhone(page)
  await page.locator('#phoneMode-practice').tap()
  await page.locator('#compactDockToggle').tap()
  const neck = page.locator('#practiceDock .fretboard')
  const widths = () => neck.evaluate((board) => board.scrollWidth / board.clientWidth)
  expect(await widths()).toBeCloseTo(1, 1)
  await page.locator('#practiceDockZoom').tap()
  await expect.poll(widths).toBeCloseTo(2, 1)

  const box = (await neck.boundingBox())!
  const cdp = await page.context().newCDPSession(page)
  const fingers = (type: string, half: number) =>
    cdp.send('Input.dispatchTouchEvent', {
      type: type as 'touchStart',
      touchPoints:
        type === 'touchEnd'
          ? []
          : [
              { x: box.x + box.width / 2 - half, y: box.y + 40, id: 1 },
              { x: box.x + box.width / 2 + half, y: box.y + 40, id: 2 },
            ],
    })
  await fingers('touchStart', 60)
  for (const half of [70, 80, 90]) await fingers('touchMove', half)
  await fingers('touchEnd', 0)
  await expect.poll(widths).toBeCloseTo(3, 1)

  // The melody note jumps up the neck, the next beat is still down at the nut.
  await page.evaluate(async () => {
    const { placeNoteOnString } = await import('/src/services/editor/noteEntry.ts')
    const { typedEventBus } = await import('/src/utils/typedEventBus.ts')
    const { selectionState } = await import('/src/stores/selectionState.ts')
    typedEventBus.emit('navigation.setClickedPos', { ...selectionState.cursor })
    if (!placeNoteOnString(4, 17)) throw new Error('no note placed')
  })
  const mark = neck.locator('.guitarNoteMarker[data-fret="17"]')
  await expect
    .poll(async () => {
      const at = (await mark.boundingBox({ timeout: 2000 }))!
      return at.x > box.x && at.x + at.width < box.x + box.width
    })
    .toBe(true)
})
