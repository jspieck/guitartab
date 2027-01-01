import { expect, test } from './test'
import { expectNoAxeViolations } from './axe'
import { waitForEditorShell } from './helpers'

test('phone: the ⋯ menu opens the grooves as a sheet and fills the song', async ({ page }) => {
  await waitForEditorShell(page)
  await page.locator('#compactMoreButton').tap()
  await page.locator('#compactMoreMenu').getByRole('button', { name: 'Drum grooves' }).tap()
  const dialog = page.locator('#groovesModal')
  await expect(dialog).toBeVisible()
  await expectNoAxeViolations(page, '#groovesModal')
  const box = (await dialog.boundingBox())!
  expect(box.width).toBeGreaterThan((page.viewportSize()!.width * 9) / 10)
  await dialog.locator('.groove-list__row').nth(1).tap()
  await dialog.locator('#groovesFill').tap()
  await expect(dialog.locator('#groovesStatus')).toContainText('a new drum track')
  const tracks = await page.evaluate(async () => (await import('/src/stores/song.ts')).default.tracks.length)
  expect(tracks).toBe(2)
})
