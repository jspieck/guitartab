import { expect, test } from './test'
import { waitForEditorShell } from './helpers'

test('phone: the ⋯ menu opens the Jam dialog as a sheet and creates a song', async ({ page }) => {
  await waitForEditorShell(page)
  await page.locator('#compactMoreButton').tap()
  await page.locator('#compactMoreMenu').getByRole('menuitem', { name: 'Jam: backing tracks…' }).tap()
  const dialog = page.locator('#jamModal')
  await expect(dialog).toBeVisible()
  const box = (await dialog.boundingBox())!
  expect(box.width).toBeGreaterThan((page.viewportSize()!.width * 9) / 10)
  await dialog.getByLabel('Chord progression').fill('Em C G D')
  await dialog.getByLabel('Style').selectOption({ label: 'Funk' })
  await dialog.locator('#jamCreate').tap()
  await expect(dialog).toBeHidden()
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const { default: Song } = await import('/src/stores/song.ts')
        return [Song.songDescription.title, Song.tracks.length, Song.numMeasures]
      }),
    )
    .toEqual(['Funk jam', 4, 5])
})
