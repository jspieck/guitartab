// @vitest-environment jsdom
import fc from 'fast-check'
import { describe, expect, it, vi } from 'vitest'
import { toRaw } from 'vue'
import type { Beat, Note } from '../src/types/song'

/**
 * Saving and reopening keeps the music: random songs (two tracks, two voices, any time
 * signature, key, tempo, repeats and markers, dotted notes, tuplets, ties, note markings) are opened, written in every format that keeps
 * strings and frets, and read back through the full import path. What sounds when, on which
 * string, must be the same. GT_PROPERTY_RUNS=500 for a longer hunt, GT_PROPERTY_SEED/PATH replay one.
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
import { buildDemoArrangement } from '../src/data/demoArrangement'
import { importSongFile, loadBuiltSong } from '../src/services/songImport'
import { songAsGp, songAsGpx, songAsMusicXml } from '../src/services/songExport'
import { currentSongAsGp5 } from '../src/services/gp5Export'
import { currentPracticeMemory } from '../src/services/practiceMemory'
import { serializeSongToGtBytes } from '../src/utils/gtSerialization'
import { songInvariantProblems } from '../src/utils/songInvariants'
import Duration from '../src/utils/duration'

/** Building blocks of a bar: ticks and the beats that take them. */
const FIGURES: { ticks: number; beats: { duration: string; dotted?: boolean; tuplet?: number }[] }[] = [
  ...[
    [64, 'w'],
    [32, 'h'],
    [16, 'q'],
    [8, 'e'],
    [4, 's'],
    [2, 't'],
  ].map(([ticks, duration]) => ({ ticks: ticks as number, beats: [{ duration: duration as string }] })),
  { ticks: 48, beats: [{ duration: 'h', dotted: true }] },
  { ticks: 24, beats: [{ duration: 'q', dotted: true }] },
  { ticks: 12, beats: [{ duration: 'e', dotted: true }] },
  { ticks: 32, beats: new Array(3).fill({ duration: 'q', tuplet: 3 }) },
  { ticks: 16, beats: new Array(3).fill({ duration: 'e', tuplet: 3 }) },
  {
    ticks: 16,
    beats: [
      { duration: 'q', tuplet: 3 },
      { duration: 'e', tuplet: 3 },
    ],
  },
  { ticks: 16, beats: new Array(5).fill({ duration: 's', tuplet: 5 }) },
  { ticks: 16, beats: new Array(6).fill({ duration: 's', tuplet: 6 }) },
  { ticks: 16, beats: new Array(7).fill({ duration: 's', tuplet: 7 }) },
]

/** Note markings every format can hold. */
const MARKS = ['dead', 'ghost', 'accentuated', 'palmMute', 'letRing', 'stacatto'] as const

const chordArb = fc.record({
  frets: fc.dictionary(fc.integer({ min: 0, max: 3 }).map(String), fc.integer({ min: 0, max: 20 }), {
    maxKeys: 3,
  }),
  tied: fc.boolean(),
  mark: fc.option(fc.constantFrom(...MARKS), { nil: null }),
})
const voiceArb = fc.record({
  figures: fc.array(fc.nat(FIGURES.length - 1), { minLength: 12, maxLength: 12 }),
  chords: fc.array(chordArb, { minLength: 8, maxLength: 8 }),
})
const songArb = fc.record({
  bars: fc.array(
    fc.record({
      signature: fc.constantFrom([4, 4], [3, 4], [6, 8], [7, 8], [2, 2], [5, 4]),
      voices: fc.tuple(voiceArb, fc.option(voiceArb, { nil: null })),
      second: voiceArb,
      key: fc.record({ fifths: fc.integer({ min: -7, max: 7 }), minor: fc.boolean() }),
      keepsKey: fc.boolean(),
      bpm: fc.option(fc.integer({ min: 40, max: 240 }), { nil: undefined }),
      repeatOpen: fc.boolean(),
      repeatClose: fc.option(fc.integer({ min: 1, max: 6 }), { nil: undefined }),
      marker: fc.option(fc.constantFrom('Intro', 'Strophe Ä', 'A & B <1>'), { nil: undefined }),
    }),
    { minLength: 1, maxLength: 4 },
  ),
  capo: fc.integer({ min: 0, max: 7 }),
})

type VoiceSpec = fc.ValueOf<typeof voiceArb>

/** The frets that sounded last in this voice, so ties continue real notes. */
function buildVoice(spec: VoiceSpec, barTicks: number, last: { beat: Beat | null }): Beat[] {
  const beats: Beat[] = []
  let left = barTicks
  let next = 0
  const add = (figure: (typeof FIGURES)[number]) => {
    for (const shape of figure.beats) {
      const { frets, tied, mark } = spec.chords[next % spec.chords.length]
      next += 1
      const beat = Song.defaultMeasure()
      beat.notes = new Array(6).fill(null)
      const continued = tied && last.beat != null && last.beat.notes.some((note) => note != null)
      for (const [string, fret] of continued
        ? last.beat!.notes.flatMap((note, i): [string, number][] => (note ? [[String(i), note.fret]] : []))
        : Object.entries(frets)) {
        beat.notes[Number(string)] = { ...Song.defaultNote(), string: Number(string), fret, tied: continued }
        if (mark != null && !continued) beat.notes[Number(string)]![mark] = true
      }
      const isRest = !beat.notes.some((note) => note != null)
      beat.duration = (isRest ? `${shape.duration}r` : shape.duration) as Beat['duration']
      beat.dotted = shape.dotted ?? false
      beat.tuplet = shape.tuplet ?? null
      beats.push(beat)
      last.beat = beat
    }
    left -= figure.ticks
  }
  for (const index of spec.figures) if (FIGURES[index].ticks <= left) add(FIGURES[index])
  while (left > 0) add(FIGURES.slice(0, 6).find((figure) => figure.ticks <= left)!)
  return beats
}

function open(spec: fc.ValueOf<typeof songArb>): void {
  // the mixer channels exist from the app's start
  Song.initEmptySong()
  const template = buildDemoArrangement()
  const keys: { fifths: number; minor: boolean }[] = []
  for (const bar of spec.bars) keys.push(bar.keepsKey && keys.length > 0 ? keys[keys.length - 1] : bar.key)
  const last = [0, 1, 2].map(() => ({ beat: null as Beat | null }))
  const tracks = [template.tracks[1], { ...template.tracks[1], name: 'Second' }].map((track, i) => ({
    ...track,
    capo: spec.capo,
    channel: { index: i, effectChannel: i },
    primaryChannel: i,
  }))
  loadBuiltSong({
    ...template,
    tracks,
    chords: [new Map(), new Map()],
    measureMeta: spec.bars.map(({ signature, bpm, repeatOpen, repeatClose, marker }, i) => ({
      ...Song.defaultMeasureMeta(),
      numerator: signature[0],
      denominator: signature[1],
      timeMeterPresent: i === 0 || spec.bars[i - 1].signature.join() !== signature.join(),
      keySignature: keys[i].fifths,
      ...(keys[i].minor ? { keyMinor: true } : {}),
      ...(i === 0 || bpm != null ? { bpm: bpm ?? 100 } : {}),
      repeatOpen,
      ...(repeatClose != null ? { repeatClose } : {}),
      ...(marker != null ? { marker: { text: marker, color: { red: 255, green: 0, blue: 0 } } } : {}),
    })),
    measures: [0, 1].map((track) =>
      spec.bars.map((bar) => {
        const ticks = Duration.getDurationOfBar({
          numerator: bar.signature[0],
          denominator: bar.signature[1],
        })
        const rest = () =>
          buildVoice({ figures: [], chords: [{ frets: {}, tied: false, mark: null }] }, ticks, { beat: null })
        if (track === 1) return [buildVoice(bar.second, ticks, last[2]), rest()]
        const [first, second] = bar.voices
        if (second == null) last[1].beat = null
        return [buildVoice(first, ticks, last[0]), second ? buildVoice(second, ticks, last[1]) : rest()]
      }),
    ),
  } as Parameters<typeof loadBuiltSong>[0])
}

/** MusicXML has no sign for these. */
const NOT_IN: Record<string, readonly string[]> = { musicxml: ['palmMute', 'letRing'] }
const marksOf = (note: Note, format: string) =>
  MARKS.filter((mark) => !note.tied && note[mark] && !NOT_IN[format]?.includes(mark)).join()

/** What a bar says about itself; the tempo counts where it changes. */
function barLines(): string[] {
  let tempo: number | undefined
  return Song.measureMeta.map((bar) => {
    const parts = [
      `${bar.numerator}/${bar.denominator}`,
      `key ${bar.keySignature}${bar.keyMinor ? 'm' : ''}`,
      bar.repeatOpen ? '|:' : '',
      bar.repeatClose != null ? `:|${bar.repeatClose}` : '',
      bar.marker?.text ?? '',
      bar.bpm != null && bar.bpm !== tempo ? `${bar.bpm} bpm` : '',
    ]
    tempo = bar.bpm ?? tempo
    return parts.filter(Boolean).join(' ')
  })
}

/** What sounds: per track, bar and voice the notes with start and length; rests are left out. */
function music(format: string): string {
  const lines: string[] = []
  toRaw(Song.measures).forEach((bars, track) =>
    bars.forEach((voices, bar) => {
      const played: string[] = []
      voices.forEach((beats, voice) => {
        let at = 0
        const sounding: string[] = []
        for (const beat of beats) {
          const ticks = Duration.getDurationOfNote(beat, false)
          const notes = Array.from(beat.notes ?? []).flatMap((note: Note | null, string) =>
            note ? [`${string}/${note.fret}${note.tied ? '~' : ''}${marksOf(note, format)}`] : [],
          )
          if (notes.length > 0) sounding.push(`${at.toFixed(2)}+${ticks.toFixed(2)} ${notes.join(' ')}`)
          at += ticks
        }
        if (sounding.length > 0) played.push(`v${voice}: ${sounding.join(' | ')}`)
      })
      // The MusicXML reader numbers the voices by when they start to play.
      const voicesKept = format !== 'musicxml'
      const shown = voicesKept ? played : played.map((line) => line.slice(4)).sort()
      lines.push(...shown.map((line) => `t${track} b${bar} ${line}`))
    }),
  )
  return [
    `${Song.numMeasures} bars`,
    ...barLines(),
    ...Song.tracks.map(
      (track) =>
        `${track.name} capo ${track.capo} ${toRaw(track.strings).slice(0, track.numStrings).join(',')}`,
    ),
    ...lines,
  ].join('\n')
}

const FORMATS: Record<string, () => Uint8Array> = {
  gt: () => serializeSongToGtBytes(currentPracticeMemory()),
  gp5: currentSongAsGp5,
  gpx: songAsGpx,
  gp: songAsGp,
  musicxml: () => new TextEncoder().encode(songAsMusicXml()),
}

const RUNS = Number(process.env.GT_PROPERTY_RUNS ?? 25)
const REPLAY = process.env.GT_PROPERTY_SEED
  ? { seed: Number(process.env.GT_PROPERTY_SEED), path: process.env.GT_PROPERTY_PATH }
  : {}

describe('save and reopen keeps the music (property)', () => {
  it.each(Object.keys(FORMATS))(
    '.%s',
    async (format) => {
      await fc.assert(
        fc.asyncProperty(songArb, async (spec) => {
          open(spec)
          expect(songInvariantProblems(toRaw(Song) as never)).toEqual([])
          const before = music(format)
          await importSongFile(`song.${format}`, FORMATS[format](), { quiet: true })
          expect(music(format)).toBe(before)
          expect(songInvariantProblems(toRaw(Song) as never)).toEqual([])
        }),
        { numRuns: RUNS, ...REPLAY },
      )
    },
    120_000,
  )
})

describe('a song that stays in one key', () => {
  // F major is -1, which old .gt files wrote for "no key"; GP5 has no minor flag in its header.
  const keys = [
    ['F major', -1, false],
    ['D minor', -1, true],
    ['A minor', 0, true],
  ] as const
  it.each(keys.flatMap((key) => Object.keys(FORMATS).map((format) => [...key, format] as const)))(
    'in %s (%i, minor %s) keeps it as .%s',
    async (_name, fifths, minor, format) => {
      loadBuiltSong(buildDemoArrangement())
      for (const bar of Song.measureMeta) {
        bar.keySignature = fifths
        if (minor) bar.keyMinor = true
        else delete bar.keyMinor
      }
      await importSongFile(`song.${format}`, FORMATS[format](), { quiet: true })
      const reopened = Song.measureMeta.map((bar) => `${bar.keySignature} ${bar.keyMinor === true}`)
      expect(new Set(reopened)).toEqual(new Set([`${fifths} ${minor}`]))
    },
  )
})
