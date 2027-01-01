import { expect, test, type Page } from './test'
import { waitForEditorShell, waitForSoundFont } from './helpers'

/**
 * Big win 22 on the dev server: song links without an account, two tabs on one song, the
 * drafts as one zip. The service worker exists only in a build: `offline.prod.spec.ts`.
 */

async function enterNote(page: Page, fret: string): Promise<void> {
  await page
    .locator('.tab-row')
    .first()
    .locator('.string-click-area')
    .first()
    .click({ position: { x: 80, y: 4 } })
  await page.keyboard.press(fret)
}

const notesOfFirstRow = (page: Page) => page.locator('.tab-row').first().locator('.note-text')

/** Writes the open song's draft now (instead of waiting 3 s for the autosave). */
async function flushDraft(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const { flushAutosave } = await import('/src/services/songAutosave.ts')
    await flushAutosave()
  })
}

test.describe('song links (#song=)', () => {
  test.use({ permissions: ['clipboard-read', 'clipboard-write'] })

  test('File → Copy link copies the song; the link opens it read-only, "Edit a copy" edits', async ({
    page,
  }) => {
    await waitForEditorShell(page)
    await enterNote(page, '7')
    await expect(notesOfFirstRow(page).filter({ hasText: /^7$/ })).toHaveCount(1)

    // the File group is folded into its menu at 1280 px (the bar's Save-as menu has the same as Link)
    await page.locator('#fileMenuButton').click()
    await page.getByRole('menuitem', { name: 'Copy link to this song' }).click()
    await expect(page.locator('#notificationLabel')).toContainText('Link copied')
    const link = await page.evaluate(() => navigator.clipboard.readText())
    expect(link).toMatch(/\/#song=[\w+$-]+$/)

    const visitor = await page.context().newPage()
    await visitor.goto(link)
    await visitor.waitForSelector('html[data-editor-ready]', { state: 'attached' })
    await expect(visitor.locator('#readOnlyBanner')).toContainText('opened from a link, read-only')
    await expect(notesOfFirstRow(visitor).filter({ hasText: /^7$/ })).toHaveCount(1)
    // no draft offer over a linked song
    await expect(visitor.locator('#autosaveBanner')).toHaveCount(0)

    // typing is refused, with the way out
    await enterNote(visitor, '9')
    await expect(visitor.locator('#notificationLabel')).toContainText('read-only')
    await expect(notesOfFirstRow(visitor).filter({ hasText: /^9$/ })).toHaveCount(0)

    await visitor.locator('#readOnlyLeave').click()
    await expect(visitor.locator('#readOnlyBanner')).toHaveCount(0)
    expect(new URL(visitor.url()).hash).toBe('')
    await enterNote(visitor, '9')
    await expect(notesOfFirstRow(visitor).filter({ hasText: /^9$/ })).toHaveCount(1)
  })

  test('a damaged link says so and leaves the editor usable', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('guitartab:demoSong', 'riff'))
    await page.goto('/#song=abc')
    await page.waitForSelector('html[data-editor-ready]', { state: 'attached' })
    await expect(page.locator('#notificationLabel')).toContainText('damaged or incomplete')
    await expect(page.locator('#readOnlyBanner')).toHaveCount(0)
  })
})

test('a second tab on the same song is read-only until "Edit here" moves the editing over', async ({
  page,
}) => {
  await waitForEditorShell(page)
  await enterNote(page, '7')
  await flushDraft(page)

  // the second tab restores the first tab's draft
  const second = await page.context().newPage()
  await waitForEditorShell(second)
  await second.evaluate(async () => {
    const { listDrafts, restoreAutosave } = await import('/src/services/songAutosave.ts')
    const [newest] = await listDrafts()
    restoreAutosave(newest)
  })
  await expect(second.locator('#readOnlyBanner')).toContainText('being edited in another tab')
  await expect(page.locator('#readOnlyBanner')).toHaveCount(0)

  // the first tab edits on; "Edit here" in the second brings that state over
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('5')
  await expect(notesOfFirstRow(page).filter({ hasText: /^5$/ })).toHaveCount(1)
  await second.locator('#readOnlyLeave').click()
  await expect(second.locator('#readOnlyBanner')).toHaveCount(0)
  await expect(notesOfFirstRow(second).filter({ hasText: /^5$/ })).toHaveCount(1)
  await expect(page.locator('#readOnlyBanner')).toContainText('being edited in another tab')
})

test('Play in one tab stops playback in the other', async ({ page }) => {
  await waitForEditorShell(page)
  await waitForSoundFont(page)
  const second = await page.context().newPage()
  await waitForEditorShell(second)
  await waitForSoundFont(second)
  const playing = (tab: Page) =>
    tab.evaluate(async () => (await import('/src/stores/settingsState.ts')).default.songPlaying)

  await page.locator('#play').click()
  await expect.poll(() => playing(page)).toBe(true)
  await second.locator('#play').click()
  await expect.poll(() => playing(page)).toBe(false)
  await expect(page.locator('#notificationLabel')).toContainText('another tab started playing')
  expect(await playing(second)).toBe(true)

  // and back again
  await page.locator('#play').click()
  await expect.poll(() => playing(second)).toBe(false)
  expect(await playing(page)).toBe(true)
})

test('"Download all" in Recover drafts saves every draft as .gt files in one zip', async ({ page }) => {
  await waitForEditorShell(page)
  await enterNote(page, '7')
  await flushDraft(page)
  await page.evaluate(async () => {
    const { toggleDraftsPanel } = await import('/src/stores/draftsPanelState.ts')
    toggleDraftsPanel()
  })
  const download = page.waitForEvent('download')
  await page.locator('#downloadAllDrafts').click()
  const file = await download
  expect(file.suggestedFilename()).toMatch(/^SereneTab drafts \d{4}-\d\d-\d\d\.zip$/)
  const bytes = await new Promise<Buffer>((resolve, reject) => {
    void file.createReadStream().then((stream) => {
      const chunks: Buffer[] = []
      stream.on('data', (chunk: Buffer) => chunks.push(chunk))
      stream.on('end', () => resolve(Buffer.concat(chunks)))
      stream.on('error', reject)
    })
  })
  // a zip whose first entry is a .gt file
  expect(bytes.subarray(0, 4).toString('hex')).toBe('504b0304')
  const nameLength = bytes.readUInt16LE(26)
  expect(bytes.subarray(30, 30 + nameLength).toString('utf8')).toMatch(/\.gt$/)
  await expect(page.locator('#notificationLabel')).toContainText('downloaded as .gt files')
})
