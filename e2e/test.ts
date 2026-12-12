import { test as base, expect } from '@playwright/test'

/**
 * `test` for every spec: Playwright's, plus an automatic check that no edit broke the song data.
 * The dev server runs the song invariants around every command, undo and redo
 * (`services/editor/songInvariantCheck.ts`) and logs a `[song invariants]` console error when
 * one adds a problem; a test that caused one fails here, with the report (audit Big win 35).
 */
export const test = base.extend<{ songInvariants: void }>({
  songInvariants: [
    async ({ page }, use) => {
      const reports: string[] = []
      page.on('console', (message) => {
        if (message.type() === 'error' && message.text().startsWith('[song invariants]'))
          reports.push(message.text())
      })
      await use()
      expect(reports.join('\n'), 'an edit broke the song data').toBe('')
    },
    { auto: true },
  ],
})

export * from '@playwright/test'
export { expect }
