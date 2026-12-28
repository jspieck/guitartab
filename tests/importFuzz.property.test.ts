// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import fc from 'fast-check'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { toRaw } from 'vue'

/**
 * Damaged files through the full import path: valid files of every format with bytes flipped,
 * cut out, repeated or cut off. Each must open as a usable song or be refused with an
 * `ImportError` that leaves the open song as it was, and never hang. (e2e/import-fuzz
 * does the same in the browser with a few fixed cases.) GT_PROPERTY_RUNS=1000 for a longer hunt.
 */

vi.mock('../src/utils/frameTasks', () => ({
  default: { mutate: (fn: () => void) => fn(), measure: (fn: () => void) => fn() },
}))
vi.mock('../src/services/audio/audioGraph', () =>
  import('./helpers/legacyMocks').then((m) => m.audioGraphModule),
)
vi.mock('../src/services/playback', () => import('./helpers/legacyMocks').then((m) => m.playbackModule))
vi.mock('../src/services/midi/liveInput', () =>
  import('./helpers/legacyMocks').then((m) => m.liveInputModule),
)

import Song from '../src/stores/song'
import { ImportError } from '../src/services/importErrors'
import { importSongFile } from '../src/services/songImport'
import { compressGtContent, decompressGtContent, serializeSongContent } from '../src/utils/gtSerialization'
import { buildGpFile, buildGpxFile } from '../src/services/gpxWriter'
import { buildGuitarProFile } from './helpers/guitarProBytes'

const read = (path: string) => new Uint8Array(readFileSync(`e2e/fixtures/files/${path}`))
const utf8 = (text: string) => new TextEncoder().encode(text)
const showcaseGpif = new TextDecoder().decode(read('showcase.gpif'))
const gtText = decompressGtContent(read('showcase.gt'))!

/** `wrap` puts the damage inside the container, where the real parsing happens. */
const SOURCES: Record<string, { file: string; bytes: Uint8Array; wrap?: (bytes: Uint8Array) => Uint8Array }> =
  {
    gp3: { file: 'x.gp3', bytes: buildGuitarProFile(3) },
    gp4: { file: 'x.gp4', bytes: buildGuitarProFile(4) },
    gp5: { file: 'x.gp5', bytes: read('showcase.gp5') },
    'gpx container': { file: 'x.gpx', bytes: buildGpxFile(showcaseGpif) },
    'gp container': { file: 'x.gp', bytes: buildGpFile(showcaseGpif) },
    'gpif text': {
      file: 'x.gp',
      bytes: utf8(showcaseGpif),
      wrap: (bytes) => buildGpFile(new TextDecoder().decode(bytes)),
    },
    musicxml: { file: 'x.musicxml', bytes: read('real/alphatab/musicxml4-partwise-anacrusis.xml') },
    midi: { file: 'x.mid', bytes: read('two-bars.mid') },
    'gt container': { file: 'x.gt', bytes: read('showcase.gt') },
    'gt text': {
      file: 'x.gt',
      bytes: utf8(gtText),
      wrap: (bytes) => compressGtContent(new TextDecoder().decode(bytes)),
    },
    chordpro: {
      file: 'x.cho',
      bytes: utf8('{title: T}\n{key: G}\n[G]Hello [C/E]world [D7]again\n\n{soc}\n[Em]La\n{eoc}\n'),
    },
  }

type Damage = {
  kind: 'flip' | 'set' | 'cut' | 'repeat' | 'truncate'
  at: number
  size: number
  value: number
}
const damageArb = fc.array(
  fc.record({
    kind: fc.constantFrom('flip', 'set', 'cut', 'repeat', 'truncate') as fc.Arbitrary<Damage['kind']>,
    at: fc.double({ min: 0, max: 1, noNaN: true, maxExcluded: true }),
    size: fc.integer({ min: 1, max: 40 }),
    value: fc.integer({ min: 0, max: 255 }),
  }),
  { minLength: 1, maxLength: 4 },
)

function damaged(bytes: Uint8Array, damage: Damage[]): Uint8Array {
  let out = Array.from(bytes)
  for (const { kind, at, size, value } of damage) {
    const index = Math.floor(at * out.length)
    if (kind === 'flip') out[index] ^= 1 << (value % 8)
    else if (kind === 'set') out[index] = value
    else if (kind === 'cut') out.splice(index, size)
    else if (kind === 'repeat') out.splice(index, 0, ...out.slice(index, index + size))
    else out = out.slice(0, Math.max(1, index))
  }
  return Uint8Array.from(out)
}

const RUNS = Number(process.env.GT_PROPERTY_RUNS ?? 40)
const REPLAY = process.env.GT_PROPERTY_SEED
  ? { seed: Number(process.env.GT_PROPERTY_SEED), path: process.env.GT_PROPERTY_PATH }
  : {}
const MAX_MS = 4000

/** What the rest of the app takes for granted of an open song. */
function structureProblems(): string[] {
  const problems: string[] = []
  const { tracks, measures, measureMeta, numMeasures, playBackInstrument } = Song
  if (tracks.length === 0 || tracks.length !== measures.length)
    problems.push(`${tracks.length} tracks, bars for ${measures.length}`)
  if (numMeasures !== measureMeta.length) problems.push(`numMeasures ${numMeasures} of ${measureMeta.length}`)
  toRaw(measures).forEach((bars, track) => {
    if (playBackInstrument[track] == null) problems.push(`track ${track} has no mixer entry`)
    if (bars.length !== measureMeta.length)
      problems.push(`track ${track}: ${bars.length} bars of ${measureMeta.length}`)
    bars.forEach((voices, bar) =>
      voices.forEach((beats, voice) => {
        if (!Array.isArray(beats) || beats.length === 0)
          problems.push(`t${track} b${bar} v${voice}: no beats`)
        else if (beats.some((beat) => !/^[whqestzo]r?$/.test(beat?.duration)))
          problems.push(`t${track} b${bar} v${voice}: a beat without a length`)
      }),
    )
  })
  measureMeta.forEach((meta, bar) => {
    if (!(meta?.numerator > 0 && meta?.denominator > 0))
      problems.push(`bar ${bar}: ${meta?.numerator}/${meta?.denominator}`)
  })
  return problems.slice(0, 5)
}

/** The song's parts with the tuplet ids counted from 0: loading a song hands out new ones. */
function songContent(): unknown[] {
  const ids = new Map<number, number>()
  return serializeSongContent()
    .split('%%%')
    .map((part) =>
      JSON.parse(part, (_key, value) => {
        if (value?.tuplet == null || value.tupletId == null) return value
        if (!ids.has(value.tupletId)) ids.set(value.tupletId, ids.size)
        return { ...value, tupletId: ids.get(value.tupletId) }
      }),
    )
}

describe('damaged files (property)', () => {
  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })
  afterEach(() => vi.restoreAllMocks())

  it.each(Object.keys(SOURCES))(
    '%s',
    async (name) => {
      const { file, bytes, wrap } = SOURCES[name]
      const whole = wrap ? wrap(bytes) : bytes
      await fc.assert(
        fc.asyncProperty(damageArb, async (damage) => {
          await importSongFile(file, whole, { quiet: true })
          expect(structureProblems(), 'undamaged').toEqual([])
          const before = songContent()
          const input = damaged(bytes, damage)
          const started = performance.now()
          try {
            await importSongFile(file, wrap ? wrap(input) : input, { quiet: true })
            expect(structureProblems()).toEqual([])
          } catch (error) {
            if (!(error instanceof ImportError)) throw error
            expect(songContent(), 'song kept after the refusal').toEqual(before)
          }
          expect(performance.now() - started, 'milliseconds').toBeLessThan(MAX_MS)
        }),
        { numRuns: RUNS, ...REPLAY },
      )
    },
    120_000,
  )
})
