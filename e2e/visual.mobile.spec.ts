import { expect, test, type Page } from './test'
import { waitForEditorShell, waitForSoundFont } from './helpers'

/** Phone layout baselines (`mobile` project, Pixel 7). Refresh: npx playwright test visual --update-snapshots */

const SCREENSHOT = { maxDiffPixelRatio: 0.01, animations: 'disabled' } as const

async function openPhoneLayout(page: Page, demo: 'riff' | 'arrangement' = 'riff'): Promise<void> {
  await waitForEditorShell(page, { demo })
  if (demo === 'arrangement') await page.getByRole('button', { name: 'Got it' }).tap()
  await expect(page.locator('#compactBar')).toBeVisible()
  await expect
    .poll(async () => Number(await page.locator('.tab-svg').getAttribute('width')))
    .toBeLessThanOrEqual(page.viewportSize()!.width)
  await page.evaluate(() => document.fonts.ready)
  // The Play button shows the SoundFont download until it is done; the baseline is after it.
  await waitForSoundFont(page)
}

test.describe('phone layout baselines', { tag: '@visual' }, () => {
  test('viewer: compact bar and tab', async ({ page }) => {
    await openPhoneLayout(page)
    await expect(page.locator('#compactBar')).toHaveScreenshot('compact-bar.png', SCREENSHOT)
    await expect(page.locator('.tab-row').first()).toHaveScreenshot('compact-tab-row.png', SCREENSHOT)
  })

  test('editing: touch note pad', async ({ page }) => {
    await openPhoneLayout(page)
    await page.locator('#phoneMode-edit').tap()
    const pad = page.locator('#touchNotePad')
    await expect(pad).toBeVisible()
    await expect(pad).toHaveScreenshot('touch-note-pad.png', SCREENSHOT)
  })

  for (const colorScheme of ['light', 'dark'] as const) {
    test.describe(colorScheme, () => {
      test.use({ colorScheme })

      for (const [turned, viewport] of [
        ['upright', { width: 390, height: 844 }],
        ['sideways', { width: 844, height: 390 }],
      ] as const) {
        test(`the three modes ${turned}`, async ({ page }) => {
          await page.setViewportSize(viewport)
          await openPhoneLayout(page, 'arrangement')
          for (const mode of ['play', 'practice', 'edit']) {
            await page.locator(`#phoneMode-${mode}`).tap()
            // The sheet is fitted to its new width a moment later.
            await page.waitForTimeout(400)
            await expect(page).toHaveScreenshot(`${mode}-${turned}-${colorScheme}.png`, SCREENSHOT)
          }
        })
      }

      for (const [turned, viewport] of [
        ['upright', { width: 390, height: 844 }],
        ['sideways', { width: 844, height: 390 }],
      ] as const) {
        test(`the bars out of the way ${turned}`, async ({ page }) => {
          await page.setViewportSize(viewport)
          await openPhoneLayout(page, 'arrangement')
          // As while playing (autoHide.ts), but standing still for the picture.
          await page.locator('#phoneMode-practice').tap()
          await page.locator('#compactDockToggle').tap()
          await page.locator('#practiceDockZoom').tap()
          // autoHide.ts comes lazily and shows the bars once when it starts. It runs when a key
          // brings them back.
          const hideBars = (key?: string) =>
            page.evaluate(async (key) => {
              const { layoutModeState } = await import('/src/stores/layoutModeState.ts')
              layoutModeState.reading = true
              if (key) document.dispatchEvent(new KeyboardEvent('keydown', { key }))
              return layoutModeState.reading
            }, key)
          await expect.poll(() => hideBars('Shift')).toBe(false)
          expect(await hideBars()).toBe(true)
          await page.waitForTimeout(500)
          await expect(page).toHaveScreenshot(`reading-${turned}-${colorScheme}.png`, SCREENSHOT)
        })
      }

      for (const [turned, viewport] of [
        ['upright', { width: 390, height: 844 }],
        // An iPhone's page between the browser's bars.
        ['upright-low', { width: 390, height: 664 }],
        ['sideways', { width: 844, height: 390 }],
      ] as const) {
        test(`the note pad's pages and the selection ${turned}`, async ({ page }) => {
          await page.setViewportSize(viewport)
          await openPhoneLayout(page, 'arrangement')
          await page.locator('#phoneMode-edit').tap()
          await page.waitForTimeout(400)
          for (const tab of turned === 'upright-low' ? ['notes', 'effects'] : ['effects', 'bar', 'text']) {
            await page.locator(`#touchPadTab-${tab}`).tap()
            await expect(page).toHaveScreenshot(`pad-${tab}-${turned}-${colorScheme}.png`, SCREENSHOT)
          }
          await page.evaluate(async () => (await import('/src/services/sectionLoops.ts')).loopBars(0, 0))
          await expect(page.locator('#phoneSelectionBar')).toBeVisible()
          await expect(page).toHaveScreenshot(`selection-${turned}-${colorScheme}.png`, SCREENSHOT)
        })
      }

      test('the sheets', async ({ page }) => {
        await openPhoneLayout(page, 'arrangement')
        for (const [button, name] of [
          ['#compactTracks', 'tracks'],
          ['#compactLoop', 'loop'],
          ['#compactSpeed', 'speed'],
          ['#compactMoreButton', 'song'],
        ]) {
          await page.locator(button).tap()
          await expect(page.locator('.phone-sheet')).toBeVisible()
          await page.waitForTimeout(400)
          await expect(page).toHaveScreenshot(`sheet-${name}-${colorScheme}.png`, SCREENSHOT)
          await page.keyboard.press('Escape')
          await expect(page.locator('.phone-sheet')).toHaveCount(0)
        }
      })
    })
  }
})
