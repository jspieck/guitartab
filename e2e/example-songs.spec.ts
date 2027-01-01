import { expect, test, type Page } from './test'
import { expectNoAxeViolations } from './axe'
import { runFromMenu, waitForEditorShell } from './helpers'

// Wide enough for the File buttons on the bar (at 1280 px they fold into the File menu).
test.use({ viewport: { width: 1400, height: 800 } })

// Example songs (audit Big win 23): MIDI files from public/examples/, converted on opening.

async function songInfo(page: Page) {
  return page.evaluate(async () => {
    const { default: Song } = await import('/src/stores/song.ts')
    const { isSongDirty } = await import('/src/services/songAutosave.ts')
    return {
      title: Song.songDescription.title,
      artist: Song.songDescription.artist,
      tracks: Song.tracks.map((track) => track.name),
      bars: Song.measures[0].length,
      dirty: isSongDirty(),
    }
  })
}

test.describe('example songs', () => {
  test('the File toolbar lists them with credits; Open loads one as a clean song', async ({ page }) => {
    await waitForEditorShell(page)
    await runFromMenu(page, 'exampleSongs')
    const dialog = page.locator('#exampleSongsModal')
    await expect(dialog).toBeVisible()
    await expect(dialog.locator('.example-song')).toHaveCount(35)
    await expectNoAxeViolations(page, '#exampleSongsModal')
    const romance = dialog.locator('.example-song', { hasText: 'Spanish Romance' })
    await expect(romance).toContainText('Typeset by Jeff Covey')
    await expect(romance.getByRole('link', { name: 'CC BY-SA 2.5' })).toHaveAttribute(
      'href',
      'https://creativecommons.org/licenses/by-sa/2.5/',
    )

    await romance.getByRole('button', { name: 'Open Spanish Romance' }).click()
    await expect(dialog).toBeHidden()
    await expect.poll(async () => (await songInfo(page)).title).toBe('Spanish Romance')
    expect(await songInfo(page)).toEqual({
      title: 'Spanish Romance',
      artist: 'Anonymous',
      tracks: ['Guitar'],
      bars: 32,
      dirty: false,
    })
    await expect(page.locator('.tab-row').first()).toBeVisible()
  })

  test('a band song written in code opens with its tracks and its own mix', async ({ page }) => {
    await waitForEditorShell(page)
    await runFromMenu(page, 'exampleSongs')
    await page.locator('#exampleSongsModal').getByRole('button', { name: 'Open Iron Meridian' }).click()
    await expect.poll(async () => (await songInfo(page)).title).toBe('Iron Meridian')
    expect(await songInfo(page)).toMatchObject({
      tracks: ['Guitar 1 (Drop D)', 'Guitar 2 (Drop D)', 'Lead Guitar', 'Bass (Drop D)', 'Drums'],
      bars: 65,
      dirty: false,
    })
    const pans = await page.evaluate(async () => {
      const { default: Song } = await import('/src/stores/song.ts')
      return Song.playBackInstrument.map((track) => track.balance)
    })
    expect(pans[0]).toBeLessThan(63)
    expect(pans[1]).toBeGreaterThan(63)
  })

  test('the list scrolls to its last song and the buttons keep to one line', async ({ page }) => {
    await waitForEditorShell(page)
    await runFromMenu(page, 'exampleSongs')
    const dialog = page.locator('#exampleSongsModal')
    await expect(dialog).toBeVisible()
    const layout = await dialog.evaluate((element) => {
      const body = element.querySelector('.modalBody')!
      body.scrollTop = body.scrollHeight
      const songs = element.querySelectorAll('.example-song')
      return {
        windowBottom: element.getBoundingClientRect().bottom,
        lastSongBottom: songs[songs.length - 1].getBoundingClientRect().bottom,
        wrappedButtons: Array.from(element.querySelectorAll<HTMLElement>('.example-songs-jam button'))
          .filter((button) => button.scrollHeight > button.offsetHeight + 4)
          .map((button) => button.id),
      }
    })
    expect(layout.lastSongBottom).toBeLessThanOrEqual(layout.windowBottom)
    expect(layout.wrappedButtons).toEqual([])
  })

  test('the first-run card offers them, and a duet opens with both parts', async ({ page }) => {
    // A first visit with the real demo shows the card.
    await page.goto('/')
    await page.waitForSelector('html[data-editor-ready]', { state: 'attached', timeout: 30_000 })
    await page.locator('#firstRunExampleSongs').click()
    await expect(page.locator('#firstRunHint')).toBeHidden()
    const dialog = page.locator('#exampleSongsModal')
    await expect(dialog).toBeVisible()
    await dialog.getByRole('button', { name: 'Open Lullaby (Wiegenlied)' }).click()
    await expect.poll(async () => (await songInfo(page)).tracks).toEqual(['Recorder', 'Guitar'])
  })
})
