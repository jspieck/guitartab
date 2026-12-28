import { expect, test, type Page } from './test'
import { expectNoAxeViolations } from './axe'
import { waitForEditorShell, waitForSoundFont } from './helpers'

// Playing along with a recording (audit Big win 27): a local audio file, lined up with the
// song's bars, drives playback; it follows the practice speed with its pitch kept.

const SAMPLE_RATE = 22050

/** A mono 16-bit WAV: a short click at each of `clicks` (seconds), `seconds` long. */
function clickTrack(seconds: number, clicks: number[]): Buffer {
  const samples = Math.round(seconds * SAMPLE_RATE)
  const data = Buffer.alloc(samples * 2)
  for (const at of clicks) {
    const start = Math.round(at * SAMPLE_RATE)
    for (let i = 0; i < 400 && start + i < samples; i += 1) {
      const value = Math.sin((2 * Math.PI * 1000 * i) / SAMPLE_RATE) * (1 - i / 400) * 0.8
      data.writeInt16LE(Math.round(value * 32767), (start + i) * 2)
    }
  }
  const header = Buffer.alloc(44)
  header.write('RIFF', 0)
  header.writeUInt32LE(36 + data.length, 4)
  header.write('WAVE', 8)
  header.write('fmt ', 12)
  header.writeUInt32LE(16, 16)
  header.writeUInt16LE(1, 20)
  header.writeUInt16LE(1, 22)
  header.writeUInt32LE(SAMPLE_RATE, 24)
  header.writeUInt32LE(SAMPLE_RATE * 2, 28)
  header.writeUInt16LE(2, 32)
  header.writeUInt16LE(16, 34)
  header.write('data', 36)
  header.writeUInt32LE(data.length, 40)
  return Buffer.concat([header, data])
}

interface SongFacts {
  bpm: number
  bars: number
  beatsPerBar: number
}

async function songFacts(page: Page): Promise<SongFacts> {
  return page.evaluate(async () => {
    const { default: Song } = await import('/src/stores/song.ts')
    const meta = Song.measureMeta[0]
    return { bpm: meta.bpm ?? Song.bpm, bars: Song.measureMeta.length, beatsPerBar: meta.numerator }
  })
}

/** The recording: 1 s of silence, then a click on every beat at 80 % of the written tempo. */
function recordingFor(song: SongFacts): { wav: Buffer; beat: number } {
  const beat = 60 / (song.bpm * 0.8)
  const beats = song.bars * song.beatsPerBar
  const clicks = Array.from({ length: beats }, (_, k) => 1 + k * beat)
  return { wav: clickTrack(1 + beats * beat + 1, clicks), beat }
}

async function openRecordingDialog(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const { DIALOGS, openDialog } = await import('/src/services/dialogs/dialogs.ts')
    await openDialog(DIALOGS.RECORDING)
  })
  await expect(page.locator('#recordingModal')).toBeVisible()
}

/** Bar starts in the recording, the map's anchors, where the recording plays now. */
async function recordingState(page: Page) {
  return page.evaluate(async () => {
    const session = await import('/src/services/recording/recordingSession.ts')
    const { recordingLink } = await import('/src/stores/recordingState.ts')
    return {
      starts: session.barLines().map((line) => line.seconds),
      anchors: recordingLink.current?.anchors ?? [],
      playhead: session.playheadPosition(),
    }
  })
}

test.describe('playing along with a recording', () => {
  test('lines up the bars by dragging, then the recording sets the tempo and follows the speed', async ({
    page,
  }) => {
    await waitForEditorShell(page)
    await waitForSoundFont(page)
    const song = await songFacts(page)
    const { wav, beat } = recordingFor(song)
    await openRecordingDialog(page)
    await expectNoAxeViolations(page, '#recordingModal')

    await page
      .locator('#recordingFileInput')
      .setInputFiles({ name: 'take.wav', mimeType: 'audio/wav', buffer: wav })
    await expect(page.locator('#recordingName')).toHaveText('take.wav')
    // bar 1 where the first click is (a slice early, so the attack isn't cut)
    await expect(page.locator('#recordingSummary')).toContainText('Bar 1 starts at 0:00.99')
    await expectNoAxeViolations(page, '#recordingModal')

    // drag the last bar's line onto its click: the bars between spread out
    const last = song.bars - 1
    const target = 1 + last * song.beatsPerBar * beat
    const geometry = await page.evaluate(
      async ({ index, seconds }) => {
        const session = await import('/src/services/recording/recordingSession.ts')
        const { recordingLink } = await import('/src/stores/recordingState.ts')
        const content = document.querySelector('.recording-wave__content') as HTMLElement
        const scroller = document.querySelector('.recording-wave__scroller') as HTMLElement
        const total = Math.max(1, recordingLink.current!.duration, session.songEnd()) + 1
        const perSecond = content.offsetWidth / total
        const line = session.barLines()[index].seconds
        scroller.scrollLeft = Math.max(0, Math.min(line, seconds) * perSecond - 60)
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
        const box = (document.querySelector('#recordingWaveform') as HTMLElement).getBoundingClientRect()
        const x = (at: number) => box.left + at * perSecond - scroller.scrollLeft
        return { from: x(line), to: x(seconds), y: box.top + box.height / 2, perSecond }
      },
      { index: last, seconds: target },
    )
    await page.mouse.move(geometry.from, geometry.y)
    await page.mouse.down()
    await page.mouse.move((geometry.from + geometry.to) / 2, geometry.y, { steps: 4 })
    await page.mouse.move(geometry.to, geometry.y, { steps: 4 })
    await page.mouse.up()
    const lined = await recordingState(page)
    expect(lined.anchors).toHaveLength(2)
    for (let bar = 0; bar < song.bars; bar += 1) {
      expect(Math.abs(lined.starts[bar] - (1 + bar * song.beatsPerBar * beat))).toBeLessThan(
        2 / geometry.perSecond + 0.02,
      )
    }
    await expect(page.locator('#recordingSummary')).toContainText(`about ${Math.round(song.bpm * 0.8)} BPM`)

    // only the recording: its sound reaches the master output
    await page.locator('#recordingSongVolume').fill('0')
    await page.locator('#recordingPlay').click()
    await expect(page.locator('#recordingPlay')).toHaveText('Stop')
    const heard = await page.evaluate(async () => {
      const { audioGraph } = await import('/src/services/audio/audioGraph.ts')
      const { recordingHooks } = await import('/src/stores/recordingState.ts')
      const samples = new Float32Array(audioGraph.masterAnalyser.fftSize)
      let peak = 0
      const until = performance.now() + 1500
      while (performance.now() < until) {
        audioGraph.masterAnalyser.getFloatTimeDomainData(samples)
        for (const value of samples) peak = Math.max(peak, Math.abs(value))
        await new Promise((resolve) => setTimeout(resolve, 20))
      }
      return { peak, driving: recordingHooks.clock != null, songLevel: audioGraph.songGain.gain.value }
    })
    expect(heard.driving).toBe(true)
    expect(heard.songLevel).toBeLessThan(0.01)
    expect(heard.peak).toBeGreaterThan(0.05)

    // the song clock and the recording agree; at half speed the recording runs at half speed
    const pace = await page.evaluate(async () => {
      const session = await import('/src/services/recording/recordingSession.ts')
      const { audioGraph } = await import('/src/services/audio/audioGraph.ts')
      const { setPlaybackRate } = await import('/src/stores/practiceState.ts')
      const measure = async () => {
        const startTime = audioGraph.getCurrentTime()
        const startAt = session.playheadPosition()!
        await new Promise((resolve) => setTimeout(resolve, 600))
        return (session.playheadPosition()! - startAt) / (audioGraph.getCurrentTime() - startTime)
      }
      const normal = await measure()
      setPlaybackRate(0.5)
      await new Promise((resolve) => setTimeout(resolve, 100))
      const half = await measure()
      setPlaybackRate(1)
      return { normal, half }
    })
    expect(pace.normal).toBeGreaterThan(0.9)
    expect(pace.normal).toBeLessThan(1.1)
    expect(pace.half).toBeGreaterThan(0.4)
    expect(pace.half).toBeLessThan(0.6)
    await page.locator('#recordingPlay').click()
    await expect(page.locator('#recordingPlay')).toHaveText('Play')
    expect((await recordingState(page)).playhead).toBeNull()
  })

  test('tapping along on the beats makes the time map', async ({ page }) => {
    await waitForEditorShell(page)
    await waitForSoundFont(page)
    const song = await songFacts(page)
    const { wav, beat } = recordingFor(song)
    await openRecordingDialog(page)
    await page
      .locator('#recordingFileInput')
      .setInputFiles({ name: 'take.wav', mimeType: 'audio/wav', buffer: wav })
    await expect(page.locator('#recordingName')).toHaveText('take.wav')

    await page.locator('#recordingTap').click()
    await expect(page.locator('#recordingTapProgress')).toHaveText('Waiting for the first tap…')
    const beats = Math.min(song.bars * song.beatsPerBar, 12)
    // press T on each click as it is heard (timed from where the recording plays)
    await page.evaluate(
      async ({ count, beatSeconds }) => {
        const session = await import('/src/services/recording/recordingSession.ts')
        for (let k = 0; k < count; k += 1) {
          const target = 1 + k * beatSeconds
          for (;;) {
            const position = session.playheadPosition()
            if (position != null && position >= target - 0.004) break
            const wait = position == null ? 5 : Math.max(0, (target - position) * 1000 - 4)
            await new Promise((resolve) => setTimeout(resolve, Math.min(wait, 50)))
          }
          window.dispatchEvent(new KeyboardEvent('keydown', { key: 't', bubbles: true }))
        }
      },
      { count: beats, beatSeconds: beat },
    )
    await expect(page.locator('#recordingTapProgress')).toContainText(`${beats} taps`)
    await page.locator('#recordingTapDone').click()
    await expect(page.locator('#recordingTap')).toBeVisible()

    const { starts } = await recordingState(page)
    const tappedBars = Math.floor(beats / song.beatsPerBar)
    for (let bar = 0; bar < tappedBars; bar += 1) {
      expect(Math.abs(starts[bar] - (1 + bar * song.beatsPerBar * beat))).toBeLessThan(0.04)
    }
    await expect(page.locator('#recordingSummary')).toContainText(`about ${Math.round(song.bpm * 0.8)} BPM`)
  })

  test('is a row in the sequencer with its waveform, mute, solo and volume', async ({ page }) => {
    await waitForEditorShell(page)
    await waitForSoundFont(page)
    const { wav } = recordingFor(await songFacts(page))
    await expect(page.locator('#recordingRow')).toHaveCount(0)
    const gridTop = () => page.locator('#sequence_0_0').evaluate((cell) => cell.getBoundingClientRect().top)
    const topWithout = await gridTop()
    await openRecordingDialog(page)
    await page
      .locator('#recordingFileInput')
      .setInputFiles({ name: 'take.wav', mimeType: 'audio/wav', buffer: wav })
    await expect(page.locator('#recordingRowWave path')).toHaveAttribute('d', /^M/)
    await page
      .locator('#recordingModal .modalCloseButton, #recordingModal [aria-label^="Close"]')
      .first()
      .click()

    // The track rows moved down together, and the indicator with them.
    const tops = await page.evaluate(() =>
      ['#recordingRow', '#recordingRowMain', '#labelImg0', '#sequence_0_0', '#indicatorCell'].map(
        (id) => document.querySelector(id)!.getBoundingClientRect().top,
      ),
    )
    expect(tops[0]).toBeCloseTo(tops[1], 0)
    expect(tops[2]).toBeCloseTo(tops[3], 0)
    expect(tops[4]).toBeCloseTo(tops[3], 0)
    const row = await page.locator('#recordingRowMain').boundingBox()
    expect(tops[3] - tops[1]).toBeCloseTo(row!.height, 0)
    await expectNoAxeViolations(page, '#sequencerBar')
    if (process.env.GT_SHOTS) await page.screenshot({ path: `${process.env.GT_SHOTS}/recording-row.png` })

    /** The loudest moment of the song's tracks and of everything, while playing for a second. */
    const listen = () =>
      page.evaluate(async () => {
        const { audioGraph } = await import('/src/services/audio/audioGraph.ts')
        const { playback } = await import('/src/services/playback/index.ts')
        const { recordingHooks } = await import('/src/stores/recordingState.ts')
        const meter = (node: AudioNode) => {
          const analyser = audioGraph.context.createAnalyser()
          analyser.fftSize = 8192
          node.connect(analyser)
          const data = new Float32Array(analyser.fftSize)
          return () => {
            analyser.getFloatTimeDomainData(data)
            return Math.max(...data.map(Math.abs))
          }
        }
        const song = meter(audioGraph.songGain)
        const all = meter(audioGraph.masterGain)
        await playback.jumpToBeat(0, 0, 0, 0)
        await new Promise((resolve) => setTimeout(resolve, 200))
        playback.togglePlayback()
        const loudest = { song: 0, all: 0, drives: recordingHooks.clock != null }
        for (let i = 0; i < 15; i += 1) {
          await new Promise((resolve) => setTimeout(resolve, 80))
          loudest.song = Math.max(loudest.song, song())
          loudest.all = Math.max(loudest.all, all())
        }
        playback.stop()
        await new Promise((resolve) => setTimeout(resolve, 400))
        return loudest
      })

    await page.locator('#recordingRowVolume').fill('0.8')
    await expect
      .poll(() =>
        page.evaluate(
          async () => (await import('/src/stores/recordingState.ts')).recordingLink.current?.volume,
        ),
      )
      .toBe(0.8)
    await page.locator('#recordingSolo').click()
    const solo = await listen()
    expect(solo.song).toBeLessThan(0.001)
    expect(solo.all).toBeGreaterThan(0.1)

    // Muted: only the tracks, still at the recording's tempo.
    await page.locator('#recordingSolo').click()
    await page.locator('#recordingMute').click()
    await expect(page.locator('#recordingMute')).toHaveAttribute('aria-pressed', 'true')
    const muted = await listen()
    expect(muted.song).toBeGreaterThan(0.001)
    expect(muted.all).toBeLessThan(muted.song * 1.5)
    expect(muted.drives).toBe(true)

    // A soloed track silences the recording as well.
    await page.locator('#recordingMute').click()
    await page.locator('.seqRow:has(#labelImg0) .soloBtn').click()
    const trackSolo = await listen()
    expect(trackSolo.song).toBeGreaterThan(0.001)
    expect(trackSolo.all).toBeLessThan(trackSolo.song * 1.5)

    // A click on the waveform goes to that bar; removing the recording removes the row.
    await page.locator('#recordingRowMain').click({ position: { x: 45, y: 15 } })
    await expect
      .poll(() =>
        page.evaluate(
          async () => (await import('/src/stores/sequencerState.ts')).sequencerState.indicator.blockId,
        ),
      )
      .toBe(1)
    await page.locator('#recordingRowSettings').click()
    await page.locator('#recordingRemove').click()
    await expect(page.locator('#recordingRow')).toHaveCount(0)
    expect(await gridTop()).toBeCloseTo(topWithout, 0)
  })
})
