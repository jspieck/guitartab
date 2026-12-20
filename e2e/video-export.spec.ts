import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from './test'
import { expectNoAxeViolations } from './axe'
import { waitForEditorShell, waitForSoundFont } from './helpers'

/** Export video: from the bar's Save-as menu, or the folded File menu on narrower windows. */
async function openVideoExport(page: Page): Promise<void> {
  const saveAs = page.locator('#downloadGP')
  if (await saveAs.isVisible()) {
    await saveAs.click()
    await page.locator('#download-video').click()
  } else {
    await page.locator('#fileMenuButton').click()
    await page.locator('#exportVideo-menuitem').click()
  }
}

// Lesson videos (audit Big win 45): File → Export video films the shown track with its
// playhead and fretboard and downloads an MP4 or WebM file.

test.describe('video export', () => {
  test('exports the loop as a WebM video the browser can play', async ({ page }) => {
    await waitForEditorShell(page)
    await waitForSoundFont(page)
    await page.evaluate(async () => {
      const range = await import('/src/services/editor/rangeSelection.ts')
      range.startRange(0, 0, 0, 1)
      range.extendRange(0, 0, 0, 2)
      range.applyRangeAsLoop()
    })
    await openVideoExport(page)
    const dialog = page.locator('#videoExportModal')
    await expect(dialog).toBeVisible()
    // the preview draws a full-size frame
    await expect
      .poll(() => page.locator('#videoExportPreview').evaluate((canvas: HTMLCanvasElement) => canvas.width))
      .toBe(1920)
    await expectNoAxeViolations(page, '#videoExportModal')

    await dialog.getByLabel(/The loop \(bar 1\)/).check()
    await dialog.getByLabel('Title card').uncheck()
    await dialog.locator('#videoExportQuality').selectOption('720p')
    // Playwright's Chromium has no H.264 encoder; WebM (VP9/VP8 + Opus) it has
    const webm = dialog.locator('#videoExportFormat option[value="webm"]')
    await expect(webm).toBeEnabled()
    await dialog.locator('#videoExportFormat').selectOption('webm')

    const downloading = page.waitForEvent('download')
    await dialog.getByRole('button', { name: 'Export' }).click()
    const download = await downloading
    expect(download.suggestedFilename()).toMatch(/ \(loop\)\.webm$/)
    await expect(dialog.locator('#videoExportMessage')).toContainText('Saved 0:0')

    const bytes = await readFile((await download.path())!)
    expect([...bytes.subarray(0, 4)]).toEqual([0x1a, 0x45, 0xdf, 0xa3])
    const played = await page.evaluate(
      async (data) => {
        const url = URL.createObjectURL(new Blob([new Uint8Array(data)], { type: 'video/webm' }))
        const video = document.createElement('video')
        video.muted = true
        video.src = url
        await new Promise((resolve, reject) => {
          video.onloadedmetadata = resolve
          video.onerror = () => reject(new Error(video.error?.message ?? 'no video'))
        })
        // WebM written without a final duration reports Infinity; ours has one
        const result = { seconds: video.duration, width: video.videoWidth, height: video.videoHeight }
        const context = new OfflineAudioContext(2, 48000, 48000)
        const audio = await context.decodeAudioData(new Uint8Array(data).buffer)
        URL.revokeObjectURL(url)
        return { ...result, audioSeconds: audio.duration }
      },
      [...bytes],
    )
    expect(played.width).toBe(1280)
    expect(played.height).toBe(720)
    // the loop (0.5 s) plus at least a second of ring-out
    expect(played.seconds).toBeGreaterThanOrEqual(1.4)
    expect(played.seconds).toBeLessThan(6)
    expect(Math.abs(played.audioSeconds - played.seconds)).toBeLessThan(0.2)
  })

  test('cancel stops a running export without a download', async ({ page }) => {
    await waitForEditorShell(page, { demo: 'arrangement' })
    await waitForSoundFont(page)
    let downloads = 0
    page.on('download', () => {
      downloads += 1
    })
    await openVideoExport(page)
    const dialog = page.locator('#videoExportModal')
    await dialog.locator('#videoExportFormat').selectOption('webm')
    await dialog.getByRole('button', { name: 'Export' }).click()
    await dialog.getByRole('button', { name: 'Cancel' }).click()
    await expect(dialog.getByRole('status')).toHaveText('Export cancelled.')
    await expect(dialog.getByRole('button', { name: 'Export' })).toBeEnabled()
    expect(downloads).toBe(0)
  })
})
