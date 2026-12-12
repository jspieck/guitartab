import { expect, test } from './test'
import { waitForEditorShell, waitForSoundFont } from './helpers'
import { marks, openListen, RIFF } from './listeningHelpers'

// Big win 37: the app listens. MIDI input is simulated through the session's own handlers
// (Playwright has no MIDI devices). The microphone test is listening-microphone.spec.ts.

test.describe('listening with MIDI', () => {
  test.beforeEach(async ({ page }) => {
    await waitForEditorShell(page)
  })

  test('playing along scores each beat on the tab and the pass, and the trainer speeds up', async ({
    page,
  }) => {
    await waitForSoundFont(page)
    await page.evaluate(async () => {
      const { loopBars } = await import('/src/services/sectionLoops.ts')
      const { setPlaybackRate } = await import('/src/stores/practiceState.ts')
      loopBars(0, 1)
      setPlaybackRate(0.7)
    })
    await openListen(page)
    const dialog = page.getByRole('dialog', { name: 'Play along' })
    await dialog.getByLabel('MIDI guitar or keyboard').check()
    await dialog.locator('#listenTrainer').check()
    await dialog.locator('#listenTarget').selectOption('0.7')
    await dialog.locator('#listenStart').click()
    await expect(dialog.locator('#listenStart')).toHaveText('Stop')

    // the first pass: beat 1 late, beat 2 a wrong note, the rest right (6 hits + a late = 81 %)
    const firstPass = await page.evaluate(async () => {
      const session = await import('/src/services/listening/listeningSession.ts')
      const { listeningState } = await import('/src/stores/listeningState.ts')
      const { listeningMarks } = await import('/src/stores/listeningMarksState.ts')
      const done = new Set<string>()
      const end = performance.now() + 20_000
      while (performance.now() < end && listeningState.passes.length === 0) {
        const pass = session.openPasses().find((open) => open.index === 1)
        for (const beat of pass?.expected ?? []) {
          if (done.has(beat.id)) continue
          done.add(beat.id)
          const index = beat.blockId * 4 + beat.beatId
          const pitches = index === 2 ? [beat.pitches[0] + 1] : beat.pitches
          session.handleOnset({ time: beat.time + (index === 1 ? 0.13 : 0.01), pitches })
        }
        await new Promise((resolve) => setTimeout(resolve, 20))
      }
      // pass 1 is scored as pass 2 begins: its marks before pass 2 judges its first beat
      const verdicts: Record<string, string> = {}
      for (const [bar, beats] of Object.entries(listeningMarks.bars)) {
        for (const [beat, mark] of Object.entries(beats)) verdicts[`${bar}:${beat}`] = mark.verdict
      }
      return { played: done.size, verdicts, accuracy: listeningState.passes[0]?.summary.accuracy }
    })
    expect(firstPass.played).toBeGreaterThanOrEqual(8)
    expect(firstPass.verdicts).toEqual({
      '0:0:0:0': 'hit',
      '0:0:0:1': 'late',
      '0:0:0:2': 'wrong',
      '0:0:0:3': 'hit',
      '0:0:1:0': 'hit',
      '0:0:1:1': 'hit',
      '0:0:1:2': 'hit',
      '0:0:1:3': 'hit',
    })
    expect(firstPass.accuracy).toBe(6.5 / 8)
    await expect(dialog.locator('.listen__table').first()).toContainText('Pass 1')
    await expect(dialog.locator('.listen__table').first()).toContainText('81 %')
    // 81 % reached the 70 % target: one trainer step faster
    const rate = await page.evaluate(
      async () => (await import('/src/stores/practiceState.ts')).practiceState.playbackRate,
    )
    expect(rate).toBe(0.75)
    // pass 2 is played to nothing: missed, drawn dashed
    await expect(page.locator('.performance-mark[data-verdict="missed"]').first()).toBeVisible({
      timeout: 5000,
    })

    await dialog.locator('#listenStart').click()
    await expect(dialog.locator('#listenStart')).toHaveText('Start and play')
    // the cut-short pass 2, where nothing was played, isn't scored as a 0 % pass
    await expect(dialog.locator('.listen__table').first()).not.toContainText('Pass 2')
    expect(
      await page.evaluate(async () => (await import('/src/stores/settingsState.ts')).default.songPlaying),
    ).toBe(false)
    // closing the window takes the marks off the tab
    await page.evaluate(async () => {
      const { closeDialog, DIALOGS } = await import('/src/services/dialogs/dialogs.ts')
      closeDialog(DIALOGS.LISTEN)
    })
    await expect(page.locator('.performance-mark')).toHaveCount(0)
  })

  test('wait mode holds the cursor on each beat until its notes are played', async ({ page }) => {
    await openListen(page)
    const dialog = page.getByRole('dialog', { name: 'Play along' })
    await dialog.getByLabel('MIDI guitar or keyboard').check()
    await dialog.getByLabel('Wait for me').check()
    await dialog.locator('#listenStart').click()
    await expect(dialog.locator('#listenWaitTarget')).toHaveText('E2')
    await expect(page.locator('.performance-mark--waiting')).toHaveCount(1)

    const press = (pitch: number) =>
      page.evaluate(async (key) => {
        const { handleMidiMessage } = await import('/src/services/listening/listeningSession.ts')
        handleMidiMessage({ data: new Uint8Array([0x90, key, 100]), timeStamp: performance.now() })
        handleMidiMessage({ data: new Uint8Array([0x80, key, 0]), timeStamp: performance.now() })
      }, pitch)
    const cursor = () =>
      page.evaluate(async () => {
        const { selectionState } = await import('/src/stores/selectionState.ts')
        return `${selectionState.cursor.blockId}:${selectionState.cursor.beatId}`
      })

    await press(41) // wrong: stays
    await expect(page.locator('.performance-mark--wrong')).toHaveCount(1)
    expect(await cursor()).toBe('0:0')
    await press(40)
    await expect.poll(cursor).toBe('0:1')
    await expect(dialog.locator('#listenWaitTarget')).toHaveText('G2')
    for (const pitch of RIFF.slice(1, 5)) await press(pitch)
    await expect.poll(cursor).toBe('1:1')
    await expect(dialog.locator('#listenWaitProgress')).toHaveText('5 beats played, 4 right the first time.')
    expect(Object.values(await marks(page)).filter((verdict) => verdict === 'retried')).toHaveLength(1)
  })
})
