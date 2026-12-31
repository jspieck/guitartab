import { expect, test } from './test'
import { waitForEditorShell } from './helpers'

/** Big win 28 on phones (the `mobile` project): practice options, tuner and the fretboard dock. */

test.describe('practice on a phone', () => {
  test.beforeEach(async ({ page }) => {
    await waitForEditorShell(page)
    await expect(page.locator('#compactBar')).toBeVisible()
  })

  test('the speed sheet opens all practice options', async ({ page }) => {
    await page.locator('#compactSpeed').click()
    await page.locator('#compactPracticeOptions').click()
    const sheet = page.locator('#practiceModal')
    await expect(sheet).toHaveClass(/active/)
    await sheet.locator('#practiceSheetSpeed').selectOption('0.5')
    expect(
      await page.evaluate(
        async () => (await import('/src/stores/practiceState.ts')).practiceState.playbackRate,
      ),
    ).toBe(0.5)
    await sheet.locator('#practiceDockSelect').selectOption('guitar')
    await page.keyboard.press('Escape')
    await expect(sheet).not.toHaveClass(/active/)
    await expect(page.locator('#practiceDock .fretboard')).toBeVisible()
  })

  test('Practice opens the tuner and toggles the fretboard', async ({ page }) => {
    await page.locator('#phoneMode-practice').click()
    await page.locator('#compactTuner').click()
    await expect(page.locator('#tunerModal')).toHaveClass(/active/)
    await page.keyboard.press('Escape')
    await page.locator('#compactDockToggle').click()
    await expect(page.locator('#practiceDock')).toBeVisible()
    await expect(page.locator('#compactDockToggle')).toHaveAttribute('aria-pressed', 'true')
    await page.locator('#compactDockToggle').click()
    await expect(page.locator('#practiceDock')).toHaveCount(0)
  })
})
