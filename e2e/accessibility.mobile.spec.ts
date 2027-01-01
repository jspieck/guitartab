import { expect, test } from './test'
import { waitForEditorShell } from './helpers'
import { expectNoAxeViolations } from './axe'

/** axe-core on the phone layout (runs in the `mobile` project). */

for (const colorScheme of ['light', 'dark'] as const) {
  test.describe(`${colorScheme} theme`, () => {
    // Contrast is measured on what is drawn: not while something fades in.
    test.use({ colorScheme, contextOptions: { reducedMotion: 'reduce' } })

    test('axe finds nothing in the three modes, upright and sideways', async ({ page }) => {
      await waitForEditorShell(page, { demo: 'arrangement' })
      await expect(page.locator('body')).toHaveAttribute('id', `${colorScheme}Mode`)
      await page.getByRole('button', { name: 'Got it' }).tap()
      for (const viewport of [
        { width: 412, height: 839 },
        { width: 844, height: 390 },
      ]) {
        await page.setViewportSize(viewport)
        for (const mode of ['play', 'practice', 'edit']) {
          await page.locator(`#phoneMode-${mode}`).tap()
          await expect(page.locator(`#phoneMode-${mode}`)).toHaveAttribute('aria-current', 'true')
          await expectNoAxeViolations(page)
        }
        for (const tab of ['effects', 'bar', 'text', 'notes']) {
          await page.locator(`#touchPadTab-${tab}`).tap()
          await expectNoAxeViolations(page)
        }
        await page.getByRole('button', { name: 'Fretboard', exact: true }).tap()
        await expect(page.locator('#touchFretboard')).toBeVisible()
        await expectNoAxeViolations(page)
        await page.getByRole('button', { name: 'Number keys' }).tap()
      }
    })

    test('axe finds nothing in the sheets', async ({ page }) => {
      await waitForEditorShell(page, { demo: 'arrangement' })
      await page.getByRole('button', { name: 'Got it' }).tap()
      for (const [button, sheet] of [
        ['#compactTracks', '#phoneTracksSheet'],
        ['#compactLoop', '#phoneLoopSheet'],
        ['#compactSpeed', '#phoneSpeedSheet'],
        ['#compactMoreButton', '#compactMoreMenu'],
      ]) {
        await page.locator(button).tap()
        await expect(page.locator(sheet)).toBeVisible()
        await expectNoAxeViolations(page, sheet)
        if (sheet === '#compactMoreMenu') {
          await page.locator('#compactSaveAs').tap()
          await expect(page.locator('#phoneSaveSheet')).toBeVisible()
          await expectNoAxeViolations(page, '#phoneSaveSheet')
        }
        await page.keyboard.press('Escape')
        await expect(page.locator('.phone-sheet')).toHaveCount(0)
      }
      await page.locator('#phoneMode-edit').tap()
      await page.evaluate(async () =>
        (await import('/src/services/editor/noteMenu.ts')).openNoteMenuAtCursor(),
      )
      await expect(page.locator('#noteSheet')).toBeVisible()
      await expectNoAxeViolations(page, '#noteSheet')
      await page.keyboard.press('Escape')
      await expect(page.locator('#noteSheet')).toHaveCount(0)

      await page.evaluate(async () => (await import('/src/services/sectionLoops.ts')).loopBars(0, 0))
      await expect(page.locator('#phoneSelectionBar')).toBeVisible()
      await expectNoAxeViolations(page)
    })
  })
}
