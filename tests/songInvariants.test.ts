// @vitest-environment jsdom
// (jsdom for the MusicXML and GPIF readers of the corpus test.)
import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import { toRaw } from 'vue'
import Song, { type Beat } from '../src/stores/song'
import { songInvariantProblems, type SongData } from '../src/utils/songInvariants'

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

function beat(duration: string, frets: Record<number, number> = {}, extra: Partial<Beat> = {}): Beat {
  const made = Song.defaultMeasure()
  made.duration = duration as never
  made.notes = new Array(6).fill(null)
  for (const [string, fret] of Object.entries(frets))
    made.notes[Number(string)] = { ...Song.defaultNote(), fret }
  return Object.assign(made, extra)
}

/** One guitar track, one 4/4 bar per entry of `bars`. */
function song(bars: Beat[][]): SongData {
  Song.initEmptySong()
  const meta = Song.measureMeta[0]
  return {
    tracks: [{ ...toRaw(Song.tracks[0]) }],
    measureMeta: bars.map(() => ({ ...meta })),
    measures: [bars.map((beats) => [beats])],
  }
}

const triplet = (duration: string, tupletId = 1) => ({ tuplet: 3, tupletId, duration }) as Partial<Beat>

describe('song invariants', () => {
  it('a full bar, a short bar and an empty placeholder voice are fine', () => {
    const data = song([[beat('h', { 0: 3 }), beat('hr')], [beat('q', { 1: 2 })]])
    data.measures[0][0].push([beat('w', {}, { empty: true }), beat('w', {}, { empty: true })])
    expect(songInvariantProblems(data)).toEqual([])
  })

  it('reports an overfull bar', () => {
    expect(songInvariantProblems(song([[beat('h', { 0: 3 }, { dotted: true }), beat('h')]]))).toEqual([
      'track 0 bar 0 voice 0 is overfull: 80 of 64 ticks',
    ])
  })

  it('accepts complete tuplets, also a dotted note filling one, and reports incomplete ones', () => {
    const complete = [
      beat('e', { 0: 1 }, triplet('e')),
      beat('er', {}, triplet('er')),
      beat('er', {}, triplet('er')),
    ]
    const dotted = [beat('q', { 0: 1 }, { ...triplet('q', 2), dotted: true })]
    expect(songInvariantProblems(song([[...complete, ...dotted, beat('h')]]))).toEqual([])
    expect(songInvariantProblems(song([[...complete.slice(0, 2), beat('h', {}, { dotted: true })]]))).toEqual(
      ['track 0 bar 0 voice 0 beats 0–1: incomplete 3-tuplet (16 plain ticks)'],
    )
  })

  it('reports a tuplet value Duration does not know (removing a tuplet used to set -1)', () => {
    expect(songInvariantProblems(song([[beat('w', { 0: 1 }, { tuplet: -1, tupletId: -1 })]]))).toContain(
      'track 0 bar 0 voice 0 beat 0: tuplet -1',
    )
  })

  it('reports notes off the strings, impossible frets and unknown note values', () => {
    const data = song([[beat('w', { 2: 41 })], [beat('x' as never)]])
    data.measures[0][0][0][0].notes[7] = { ...Song.defaultNote(), fret: 1 }
    expect(songInvariantProblems(data)).toEqual([
      'track 0 bar 0 voice 0 beat 0 string 2: fret 41',
      'track 0 bar 0 voice 0 beat 0: note on string 7, the track has 6',
      'track 0 bar 1 voice 0 beat 0: duration "x"',
    ])
  })

  it('drum tracks hold MIDI drum numbers, each on its drum map line', () => {
    const data = song([[beat('w', { 0: 36, 1: 42 })]])
    data.tracks[0] = { ...data.tracks[0], drumMap: [36, 38], numStrings: 2 }
    expect(songInvariantProblems(data)).toEqual([
      'track 0 bar 0 voice 0 beat 0: drum 42 on the line of drum 38',
    ])
  })

  it('a tie with a recorded origin points at a note on the same string', () => {
    const tied = { ...Song.defaultNote(), fret: 3, tied: true, tiedTo: { blockId: 0, beatId: 0 } }
    const data = song([[beat('h', { 0: 3 }), beat('h')]])
    data.measures[0][0][0][1].notes[0] = tied
    expect(songInvariantProblems(data)).toEqual([])
    data.measures[0][0][0][1].notes[0] = { ...tied, tiedTo: { blockId: 0, beatId: 1 } }
    data.measures[0][0][0][1].notes[0] = { ...tied, string: 1 }
    data.measures[0][0][0][1].notes[1] = { ...tied, string: 1 }
    expect(songInvariantProblems(data)).toEqual([
      'track 0 bar 0 voice 0 beat 1 string 1: tied to bar 0 beat 0, which has no note there',
    ])
    // -1/-1 = origin not recorded (the default note): not checked.
    data.measures[0][0][0][1].notes[1] = { ...tied, tiedTo: { blockId: -1, beatId: -1 } }
    expect(songInvariantProblems(data)).toEqual([])
  })

  it('reports tracks and bars that do not line up', () => {
    const data = song([[beat('w')], [beat('w')]])
    data.measures[0].pop()
    expect(songInvariantProblems(data)).toEqual(['track 0 has 1 bars, the song 2'])
  })
})

// Everything the app ships or reads: the demo songs must be clean, and real files from other
// programs may only have the problems pinned here (they are in the files themselves: alphaTab's
// test files have deliberately overfull bars, and its effects file a lone 5-tuplet note).
const REAL = 'e2e/fixtures/files/real'
const KNOWN_SOURCE_PROBLEMS: Record<string, string[]> = {
  'guitarpro3-effects.gp3': ['overfull', 'incomplete 5-tuplet'],
  'guitarpro5-effects.gp5': ['overfull', 'incomplete 5-tuplet'],
  'guitarpro6-effects.gpx': ['overfull', 'incomplete 5-tuplet'],
  'guitarpro7-effects.gp': ['overfull', 'incomplete 5-tuplet'],
  'guitarpro3-notes.gp3': ['overfull'],
  'guitarpro4-notes.gp4': ['overfull'],
  'guitarpro5-notes.gp5': ['overfull'],
  'guitarpro6-notes.gpx': ['overfull'],
  'guitarpro7-notes.gp': ['overfull'],
  'guitarpro3-time-signatures.gp3': ['overfull'],
}

describe('song invariants on every song the app ships or reads', () => {
  const files = [
    ...['alphatab', 'mutopia'].flatMap((folder) =>
      readdirSync(`${REAL}/${folder}`).map((name) => [`${REAL}/${folder}/${name}`, name]),
    ),
    ...['open-road.gpx', 'showcase.gp5', 'showcase.gt', 'two-bars.mid'].map((name) => [
      `e2e/fixtures/files/${name}`,
      name,
    ]),
    ...readdirSync('public/examples')
      .filter((name) => name.endsWith('.mid'))
      .map((name) => [`public/examples/${name}`, name]),
  ]

  it('files: only the problems already in the source', async () => {
    const { importSongFile } = await import('../src/services/songImport')
    const { songState } = await import('../src/stores/songState')
    const found: Record<string, string[]> = {}
    for (const [path, name] of files) {
      await importSongFile(name, new Uint8Array(readFileSync(path)))
      const problems = songInvariantProblems(toRaw(songState) as unknown as SongData)
      if (problems.length > 0)
        found[name] =
          name in KNOWN_SOURCE_PROBLEMS
            ? [
                ...new Set(
                  problems.map((problem) => problem.replace(/^.*(overfull|incomplete \d+-tuplet).*$/, '$1')),
                ),
              ]
            : problems
    }
    expect(found).toEqual(KNOWN_SOURCE_PROBLEMS)
  }, 120_000)

  it('the demo arrangement and the example shuffle are clean', async () => {
    const { applyGpifSong } = await import('../src/services/import/songData')
    const { songState } = await import('../src/stores/songState')
    const { buildDemoArrangement } = await import('../src/data/demoArrangement')
    const { buildShuffle } = await import('../src/data/exampleShuffle')
    for (const build of [buildDemoArrangement, buildShuffle]) {
      applyGpifSong(build())
      expect(songInvariantProblems(toRaw(songState) as unknown as SongData)).toEqual([])
    }
  })
})
