import { mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from './test'
import { waitForEditorShell } from './helpers'
import { marks, openListen, RIFF } from './listeningHelpers'
import { onOneString, renderClip, SAMPLE_RATE } from '../tests/helpers/pluckedClips'

// Big win 37, the microphone for real: Chromium's fake capture device plays a synthesized
// guitar take of the riff into getUserMedia (launch options force their own worker, so this
// is a file of its own).
const recording = join(tmpdir(), 'guitartab-e2e', 'riff-take.wav')
mkdirSync(join(tmpdir(), 'guitartab-e2e'), { recursive: true })
writeFileSync(
  recording,
  wavFile(
    renderClip(
      onOneString(RIFF.map((pitch, index) => ({ time: 0.6 + index * 0.9, pitches: [pitch], level: 0.4 }))),
      0.6 + RIFF.length * 0.9 + 0.6,
      { noise: 0.002 },
    ),
  ),
)

function wavFile(samples: Float32Array): Buffer {
  const data = Buffer.alloc(samples.length * 2)
  samples.forEach((sample, index) =>
    data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, sample)) * 32767), index * 2),
  )
  const header = Buffer.alloc(44)
  header.write('RIFF', 0)
  header.writeUInt32LE(36 + data.length, 4)
  header.write('WAVEfmt ', 8)
  header.writeUInt32LE(16, 16)
  header.writeUInt16LE(1, 20) // PCM
  header.writeUInt16LE(1, 22) // mono
  header.writeUInt32LE(SAMPLE_RATE, 24)
  header.writeUInt32LE(SAMPLE_RATE * 2, 28)
  header.writeUInt16LE(2, 32)
  header.writeUInt16LE(16, 34)
  header.write('data', 36)
  header.writeUInt32LE(data.length, 40)
  return Buffer.concat([header, data])
}

test.use({
  launchOptions: {
    args: [
      '--use-fake-ui-for-media-stream',
      '--use-fake-device-for-media-stream',
      `--use-file-for-fake-audio-capture=${recording}`,
    ],
  },
  permissions: ['microphone'],
})

test('wait mode hears the riff played into the microphone', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'fake audio capture is a Chromium switch')
  await waitForEditorShell(page)
  await openListen(page)
  const dialog = page.getByRole('dialog', { name: 'Play along' })
  await dialog.getByLabel('Microphone').check()
  await dialog.getByLabel('Wait for me').check()
  await dialog.locator('#listenStart').click()
  await expect(dialog.locator('#listenStart')).toHaveText('Stop')
  // the take loops; every riff note heard moves the cursor on
  await expect(dialog.locator('#listenWaitProgress')).toHaveText(/^[89] beats played|^1\d beats played/, {
    timeout: 25_000,
  })
  const verdicts = Object.values(await marks(page))
  expect(verdicts.filter((verdict) => verdict === 'hit').length).toBeGreaterThanOrEqual(6)
  await expect(dialog.locator('.listen__meter')).toBeVisible()
})
