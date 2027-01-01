import { expect, test } from './test'
import { waitForEditorShell } from './helpers'
import { expectNoAxeViolations } from './axe'

test('the phone writes the chord line in its own sheet', async ({ page }) => {
  await waitForEditorShell(page)
  const gotIt = page.getByRole('button', { name: 'Got it' })
  if (await gotIt.isVisible()) await gotIt.tap()
  await page.locator('#compactMoreButton').tap()
  await page.locator('#compactChordLine').click()
  const sheet = page.locator('#chordLineModal')
  await expect(sheet).toHaveClass(/active/)
  await sheet.getByRole('button', { name: /^Bar 2\b/ }).click()
  await sheet.getByRole('button', { name: 'F IV' }).first().click()
  await expect(sheet.getByRole('button', { name: 'Bar 2 F' })).toHaveAttribute('aria-pressed', 'true')
  await sheet.locator('.chord-list__beats button').nth(2).click()
  await sheet.getByLabel('Chord name').fill('G7')
  await sheet.getByRole('button', { name: 'Set' }).click()
  await expect(sheet.getByRole('button', { name: 'Bar 2 F G7' })).toBeVisible()
  await expectNoAxeViolations(page, '#chordLineModal')
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(wide).toBeLessThanOrEqual(0)
})
