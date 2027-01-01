import { expect, test } from './test'
import { expectNoAxeViolations } from './axe'
import { runFromMenu, waitForEditorShell } from './helpers'

// Song from audio (a trial, dev server only): a synthesized recording of plucked strings, through
// the note recognition in its worker, to a song that plays with the recording.

// Wide enough for the File buttons on the bar (at 1280 px they fold into the File menu).
test.use({ viewport: { width: 1400, height: 900 }, actionTimeout: 10_000 })

const RATE = 22050
const BPM = 100
/** Quarter notes, two bars of 4/4. */
const MELODY = [45, 52, 57, 60, 43, 50, 55, 59]

/** No repeated notes: how well those are heard is up to the model, not tested here. */
const BASS_LINE = [33, 40, 36, 33, 31, 38, 35, 31]

/** Plucked strings (Karplus-Strong), a second of silence first. */
function plucked(pitches: readonly number[]): Float64Array {
  const quarter = (60 / BPM) * RATE
  const samples = new Float64Array(Math.ceil(RATE + pitches.length * quarter + RATE))
  let seed = 1
  pitches.forEach((pitch, i) => {
    const period = RATE / (440 * 2 ** ((pitch - 69) / 12))
    const string = Array.from({ length: Math.round(period) }, () => {
      seed = (seed * 16807) % 2147483647
      return seed / 1073741823.5 - 1
    })
    const start = Math.round(RATE + i * quarter)
    for (let n = 0; n < quarter * 0.95; n += 1) {
      const at = n % string.length
      samples[start + n] += 0.4 * string[at]
      string[at] = 0.498 * (string[at] + string[(at + 1) % string.length])
    }
  })
  return samples
}

/** A 16-bit WAV file, a channel per list of samples. */
function wav(...channels: Float64Array[]): Buffer {
  const bytes = channels.length * 2
  const size = channels[0].length * bytes
  const file = Buffer.alloc(44 + size)
  file.write('RIFF', 0)
  file.writeUInt32LE(36 + size, 4)
  file.write('WAVEfmt ', 8)
  file.writeUInt32LE(16, 16)
  file.writeUInt16LE(1, 20)
  file.writeUInt16LE(channels.length, 22)
  file.writeUInt32LE(RATE, 24)
  file.writeUInt32LE(RATE * bytes, 28)
  file.writeUInt16LE(bytes, 32)
  file.writeUInt16LE(16, 34)
  file.write('data', 36)
  file.writeUInt32LE(size, 40)
  channels.forEach((samples, channel) =>
    samples.forEach((value, i) =>
      file.writeInt16LE(Math.round(Math.max(-1, Math.min(1, value)) * 32767), 44 + i * bytes + channel * 2),
    ),
  )
  return file
}

test('turns a recording into a song that plays with it', async ({ page }) => {
  await waitForEditorShell(page)
  await runFromMenu(page, 'exampleSongs')
  await page.locator('#exampleSongsTranscribe').click()
  const dialog = page.locator('#transcribeModal')
  await expect(dialog).toBeVisible()

  await dialog
    .locator('#transcribeFileInput')
    .setInputFiles({ name: 'broken.wav', mimeType: 'audio/wav', buffer: Buffer.from('no audio') })
  await expect(dialog.locator('#transcribeError')).toContainText('couldn’t be read as audio')

  await dialog
    .locator('#transcribeFileInput')
    .setInputFiles({ name: 'My riff.wav', mimeType: 'audio/wav', buffer: wav(plucked(MELODY)) })
  await expect(dialog.locator('#transcribeHeard')).toContainText('notes heard', { timeout: 45_000 })
  await expect(dialog.locator('#transcribeError')).toHaveCount(0)

  // Tapping: T on every beat as it is heard, from the first note, a second in.
  await expect(dialog.locator('#transcribeCreate')).toBeDisabled()
  await dialog.locator('#transcribeStartTapping').click()
  await page.evaluate(
    async ([beats, seconds]) => {
      const { transcriptionState } = await import('/src/stores/transcriptionState.ts')
      for (let beat = 0; beat < beats; beat += 1) {
        while (transcriptionState.position < 1 + beat * seconds) await new Promise(requestAnimationFrame)
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 't', cancelable: true }))
      }
    },
    [MELODY.length + 1, 60 / BPM],
  )
  await expect(dialog.locator('#transcribeTaps')).toContainText('9 taps')
  await dialog.locator('#transcribeTapDone').click()
  await expect(dialog.locator('#transcribeCreate')).toBeEnabled()
  const tapped = await page.evaluate(async () => {
    const { barLines } = await import('/src/services/transcription/transcriptionSession.ts')
    return barLines()
  })
  expect(tapped).toHaveLength(3)
  for (const [bar, line] of tapped!.entries()) expect(Math.abs(line - (1 + bar * 2.4))).toBeLessThan(0.06)

  // Steady: a wrong tempo typed near the real one snaps to it.
  await dialog.locator('#transcribeSteady').check()
  await dialog.locator('#transcribeTempo').fill('98')
  await dialog.locator('#transcribeTempo').press('Tab')
  await expect
    .poll(async () => Number(await dialog.locator('#transcribeTempo').inputValue()))
    .toBeCloseTo(BPM, 0)
  await expectNoAxeViolations(page, '#transcribeModal')
  const overflow = await dialog.evaluate((element) => {
    const right = element.getBoundingClientRect().right
    return [...element.querySelectorAll('button, select, input[type=number]')]
      .filter((control) => control.getBoundingClientRect().right > right)
      .map((control) => control.id)
  })
  expect(overflow).toEqual([])
  if (process.env.GT_SHOTS) await page.screenshot({ path: `${process.env.GT_SHOTS}/dialog.png` })
  await dialog.locator('#transcribeCreate').click()
  await expect(dialog).toBeHidden()
  // The recording is linked and drives the song's clock.
  await expect
    .poll(() =>
      page.evaluate(async () => (await import('/src/stores/recordingState.ts')).recordingHooks.clock != null),
    )
    .toBe(true)

  const result = await page.evaluate(async () => {
    const { default: Song } = await import('/src/stores/song.ts')
    const { recordingLink } = await import('/src/stores/recordingState.ts')
    return {
      title: Song.songDescription.title,
      tracks: Song.tracks.map((track) => track.name),
      bpm: Song.bpm,
      bars: Song.measures[0].map((bar) =>
        bar[0].flatMap((beat) =>
          Array.from(beat.notes, (note, string) =>
            note && !note.tied ? Song.tracks[0].strings[string] + note.fret : null,
          ).filter((pitch) => pitch != null),
        ),
      ),
      link: recordingLink.current && {
        name: recordingLink.current.name,
        anchors: recordingLink.current.anchors,
      },
    }
  })
  expect(result).toMatchObject({ title: 'My riff', tracks: ['Guitar'], bpm: BPM })
  expect(result.bars).toEqual([MELODY.slice(0, 4), MELODY.slice(4)])
  expect(result.link?.name).toBe('My riff.wav')
  // Bar 1 starts with the first note, a second into the recording.
  expect(result.link!.anchors[0][1]).toBeCloseTo(1, 1)
  if (process.env.GT_SHOTS) await page.screenshot({ path: `${process.env.GT_SHOTS}/song.png` })
})

// Stands in for the splitting library and its 56 MB model: the left channel is the guitar, the
// right one the bass.
const FAKE_SPLITTER = `export const Separator = {
  load: async (model, { onProgress }) => {
    onProgress('download', 1, 2)
    return {
      separate: async (audio) => {
        const stem = (channel) => {
          const data = audio.getChannelData(channel)
          return Float32Array.from({ length: data.length * 2 }, (_, i) => data[i >> 1])
        }
        const silence = new Float32Array(audio.length * 2)
        return { stems: { guitar: stem(0), bass: stem(1), piano: silence, other: silence } }
      },
      unload: async () => {},
    }
  },
}`

test('splits a band into a guitar and a bass track', async ({ page }) => {
  // The dialog is at its tallest here: everything must stay reachable in a low window.
  await page.setViewportSize({ width: 1400, height: 640 })
  await page.route('**/node_modules/unblend/dist/index.js*', (route) =>
    route.fulfill({ contentType: 'text/javascript', body: FAKE_SPLITTER }),
  )
  await waitForEditorShell(page)
  await runFromMenu(page, 'exampleSongs')
  await page.locator('#exampleSongsTranscribe').click()
  const dialog = page.locator('#transcribeModal')
  await dialog.locator('#transcribeRecording').selectOption('band')
  await expect(dialog.locator('#transcribeSplitNote')).toContainText('56 MB')
  await dialog.locator('#transcribeFileInput').setInputFiles({
    name: 'Band.wav',
    mimeType: 'audio/wav',
    buffer: wav(plucked(MELODY), plucked(BASS_LINE)),
  })
  await expect(dialog.locator('#transcribeHeard')).toContainText('notes heard', { timeout: 45_000 })
  await expect(dialog.locator('#transcribeError')).toHaveCount(0)

  // A part can be heard alone, and the guitar made from other sounds: that listens again.
  await dialog.locator('#transcribePlay-1').click()
  await expect(dialog.locator('#transcribePlay-1')).toHaveText('Stop')
  await dialog.locator('#transcribeGuitarSource').selectOption('guitar')
  await expect(dialog.locator('#transcribeHeard')).toBeVisible({ timeout: 45_000 })
  await expect(dialog.locator('#transcribePlay-1')).toHaveText('Play')

  await dialog.locator('#transcribeSteady').check()
  await dialog.locator('#transcribeTempo').fill('98')
  await dialog.locator('#transcribeTempo').press('Tab')
  await expectNoAxeViolations(page, '#transcribeModal')
  await dialog.locator('#transcribeCreate').click()
  await expect(dialog).toBeHidden()

  const tracks = await page.evaluate(async () => {
    const { default: Song } = await import('/src/stores/song.ts')
    return Song.tracks.map((track, i) => ({
      name: track.name,
      pitches: Song.measures[i].flatMap((bar) =>
        bar[0].flatMap((beat) =>
          Array.from(beat.notes, (note, string) =>
            note && !note.tied ? track.strings[string] + note.fret : null,
          ).filter((pitch) => pitch != null),
        ),
      ),
    }))
  })
  expect(tracks).toEqual([
    { name: 'Guitar', pitches: MELODY },
    { name: 'Bass', pitches: BASS_LINE },
  ])
})
