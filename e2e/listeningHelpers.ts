import { expect, type Page } from './test'

/** The riff of waitForEditorShell: E2 G2 B2 E2 | E2 G2 B2 E3, quarter notes at 90 bpm. */
export const RIFF = [40, 43, 47, 40, 40, 43, 47, 52]

export async function openListen(page: Page): Promise<void> {
  await page.locator('#speedTrainerToggle').click()
  await page.locator('#openListen').click()
  await expect(page.getByRole('dialog', { name: 'Play along' })).toBeVisible()
  await expect(page.getByRole('dialog', { name: 'Practice options' })).toHaveCount(0)
}

export async function marks(page: Page): Promise<Record<string, string>> {
  return page.evaluate(async () => {
    const { listeningMarks } = await import('/src/stores/listeningMarksState.ts')
    const found: Record<string, string> = {}
    for (const [bar, beats] of Object.entries(listeningMarks.bars)) {
      for (const [beat, mark] of Object.entries(beats)) found[`${bar}:${beat}`] = mark.verdict
    }
    return found
  })
}
