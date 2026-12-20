import { expect, test } from './test'
import { waitForEditorShell } from './helpers'

test('phone: the ⋯ menu opens the song sheet as a bottom sheet', async ({ page }) => {
  await waitForEditorShell(page)
  page.on('dialog', (dialog) => void dialog.accept())
  await page.locator('#compactMoreButton').tap()
  await page
    .locator('#compactMoreMenu')
    .getByRole('menuitem', { name: 'Song sheet: chords and lyrics…' })
    .tap()
  const dialog = page.locator('#songSheetModal')
  await expect(dialog).toBeVisible()
  const box = (await dialog.boundingBox())!
  expect(box.width).toBeGreaterThan((page.viewportSize()!.width * 9) / 10)
  await dialog.locator('#songSheetTabPaste').tap()
  await dialog.locator('#songSheetExample').tap()
  await dialog.locator('#songSheetOpen').tap()
  await expect(dialog.locator('.song-sheet__title')).toHaveText('Morning Road')
  // The controls wrap inside the sheet: nothing sticks out sideways.
  const overflow = await dialog.locator('.song-sheet').evaluate((el) => el.scrollWidth - el.clientWidth)
  expect(overflow).toBeLessThanOrEqual(1)
})
