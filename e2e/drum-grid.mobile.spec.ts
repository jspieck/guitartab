import { expect, test } from './test'
import { expectNoAxeViolations } from './axe'
import { waitForEditorShell } from './helpers'

// The step grid on a phone (audit Big win 52): one bar without sideways scrolling, painted with a finger.

test('phone: a finger paints a row of the step grid', async ({ page }) => {
  await waitForEditorShell(page, { demo: 'arrangement' })
  await page.getByRole('button', { name: 'Got it' }).click()
  await page.evaluate(async () => {
    const { switchTrack } = await import('/src/services/editor/trackLoading.ts')
    switchTrack(3, 0)
    const { DIALOGS, openDialog } = await import('/src/services/dialogs/dialogs.ts')
    await openDialog(DIALOGS.DRUM_GRID, {})
  })
  const dialog = page.locator('#drumGridModal')
  await expect(dialog.locator('.drum-grid-title')).toHaveText('Bar 1')
  await expectNoAxeViolations(page, '#drumGridModal')
  const scroll = dialog.locator('.drum-grid-scroll')
  expect(await scroll.evaluate((element) => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(1)

  const cells = dialog.getByRole('gridcell', { name: /^High tom/ })
  await expect(dialog.locator('[aria-label^="High tom"][aria-selected="true"]')).toHaveCount(0)
  // the sheet has stopped sliding in
  await expect.poll(async () => (await cells.first().boundingBox())!.y).toBeLessThan(700)
  await page.waitForTimeout(400)
  const from = (await cells.nth(2).boundingBox())!
  const to = (await cells.nth(6).boundingBox())!
  const cdp = await page.context().newCDPSession(page)
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x = 0, y = 0) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] })
  const y = from.y + from.height / 2
  await touch('touchStart', from.x + 6, y)
  for (let i = 1; i <= 4; i += 1) await touch('touchMove', from.x + 6 + ((to.x - from.x) * i) / 4, y)
  await touch('touchEnd')
  await expect(dialog.locator('[aria-label^="High tom"][aria-selected="true"]')).toHaveCount(5)
  // (a click: Chromium swallows the first emulated tap after an emulated drag, wherever it was)
  await dialog.locator('#drumGridUndo').click()
  await expect(dialog.locator('[aria-label^="High tom"][aria-selected="true"]')).toHaveCount(0)
})
