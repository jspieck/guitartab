// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'

/** "Drums for this riff" (Big win 52): what the analysis hears, and the three grooves over it. */

vi.mock('../src/utils/frameTasks', () => ({
  default: { mutate: (fn: () => void) => fn(), measure: (fn: () => void) => fn() },
}))
vi.mock('../src/services/audio/audioGraph', () =>
  import('./helpers/legacyMocks').then((m) => m.audioGraphModule),
)
vi.mock('../src/services/audio/samplePlayer', () => ({ samplePlayer: { playFret: vi.fn(() => null) } }))
vi.mock('../src/services/playback', () => import('./helpers/legacyMocks').then((m) => m.playbackModule))
vi.mock('../src/services/midi/liveInput', () =>
  import('./helpers/legacyMocks').then((m) => m.liveInputModule),
)

import Song, { type Beat, type Note } from '../src/stores/song'
import type { NoteLengthCode } from '../src/types/tab'
import { beat, GUITAR } from '../src/data/songBuilder'
import type { MeterName } from '../src/data/grooves/format'
import { parseMeter } from '../src/data/grooves/format'
import { DEFAULT_FILL_OPTIONS, handsOn } from '../src/data/grooves/plan'
import { analyseRiff } from '../src/services/grooves/riffAnalysis'
import { riffOf, riffOffers, riffTracks } from '../src/services/grooves/riffGrooves'
import { fillDrums } from '../src/services/grooves/fillCommands'
import { loadSongIntoEditor } from '../src/services/editor/trackLoading'
import { takeSongInvariantFailures } from '../src/services/editor/songInvariantCheck'
import { undoHistory } from '../src/services/editor/editCommands'

const [KICK, SNARE] = [36, 38]
/**
 * A bar as text, one sixteenth (or `length`) per sign: `X` accent, `x` note, `m` palm mute, `C`
 * chord, `d` dead note, `.` rest.
 */
function riffBar(text: string, length: NoteLengthCode = 's', tuplet: number | null = null): Beat[] {
  const marks: Record<string, Partial<Note>> = {
    X: { accentuated: true },
    m: { palmMute: true },
    d: { dead: true },
  }
  return [...text.replace(/\s/g, '')].map((sign) => {
    const strings = sign === 'C' ? [0, 1, 2] : [0]
    const notes =
      sign === '.' ? [] : strings.map((s) => [s, 2, marks[sign] ?? {}] as [number, number, object])
    return beat(length, GUITAR.length, notes, tuplet ? { tuplet } : {})
  })
}
const analyse = (bars: Beat[][], meter: MeterName = '4/4') =>
  analyseRiff(bars.map((one) => ({ voices: [one], meter })))
const marks = (flags: readonly boolean[]) => flags.map((on) => (on ? 'x' : '.')).join('')
const row = (bar: Map<number, unknown>[] | null, drum: number) => marks(bar!.map((hits) => hits.has(drum)))
const offersFor = (bars: Beat[][], meter: MeterName = '4/4') => riffOffers(analyse(bars, meter), 140)
const first = (offer: ReturnType<typeof riffOffers>[number], meter: MeterName = '4/4') =>
  offer.source.bar(0, 0, meter)

describe('reading a riff', () => {
  it('accents stand out of plain notes', () => {
    const { accents } = analyse([riffBar('Xxxx xxXx xxxx Xxxx')])
    expect(marks(accents[0])).toBe('x.....x.....x...')
  })

  it('open notes stand out of palm mutes, dead notes never do', () => {
    const { accents } = analyse([riffBar('xmmx mmxm mmxd mmmm')])
    expect(marks(accents[0])).toBe('x..x..x...x.....')
  })

  it('in an even riff with room every note counts; a wall of sixteenths counts on the eighths', () => {
    expect(marks(analyse([riffBar('m..m ..m. m..m ....')]).accents[0])).toBe('x..x..x.x..x....')
    expect(marks(analyse([riffBar('mmmm mmmm mmmm mmmm')]).accents[0])).toBe('x.x.x.x.x.x.x.x.')
  })

  it('cuts triplet bars into triplets', () => {
    const { bars } = analyse([riffBar('xxx xxx xxx xxx', 'e', 3)])
    expect(bars[0].weights).toHaveLength(12)
  })

  it('ties are not struck again', () => {
    const tied = riffBar('x...x...')
    tied[4].notes.forEach((note) => note && (note.tied = true))
    expect(analyse([tied], '2/4').bars[0].weights.filter((weight) => weight > 0)).toHaveLength(1)
  })
})

describe('three grooves for a riff', () => {
  const riff = [riffBar('X..X ..X. ..X. X...')]

  it('locked: the kick is on the accents, the snare on 2 and 4', () => {
    const bar = first(offersFor(riff)[0])
    expect(row(bar, SNARE)).toBe('....x.......x...')
    // the accent under the snare stays the snare's
    expect(row(bar, KICK)).toBe('x..x..x...x.....')
  })

  it('backbeat: kick on 1 and 3 and at most two accents of the riff', () => {
    const bar = first(offersFor(riff)[1])
    expect(row(bar, SNARE)).toBe('....x.......x...')
    const kicks = [...row(bar, KICK)].filter((sign) => sign === 'x').length
    expect(row(bar, KICK)[0] + row(bar, KICK)[8]).toBe('xx')
    expect(kicks).toBeLessThanOrEqual(4)
  })

  it('half-time: one snare, on 3', () => {
    expect(row(first(offersFor(riff)[2]), SNARE)).toBe('........x.......')
  })

  it('a bar where the riff rests keeps the form', () => {
    const bar = first(offersFor([riffBar('.... .... .... ....')])[0])
    expect(row(bar, KICK)).toBe('x.......x.......')
  })

  it('the same riff gives the same drums', () => {
    expect(first(offersFor(riff)[0])).toEqual(first(offersFor(riff)[0]))
  })
})

describe('written into a song', () => {
  /** A guitar track whose riff runs through every bar. */
  function load(meter: MeterName, bars: number, make: () => Beat[]): void {
    Song.initEmptySong()
    Song.measureMeta.length = bars
    Song.measures[0].length = bars
    loadSongIntoEditor(0)
    Song.measureMeta.forEach((meta, blockId) => {
      Object.assign(meta, parseMeter(meter))
      Song.measures[0][blockId].forEach((_, voiceId) => Song.initEmptyMeasure(0, blockId, voiceId))
      Song.measures[0][blockId][0].splice(0, 99, ...make())
    })
    undoHistory.clear()
  }
  beforeEach(() => load('4/4', 8, () => riffBar('X.mm x.mm X.mm x.x.')))

  it('offers the tracks with notes to follow', () => {
    expect(riffTracks({ first: 0, last: 7 }).map((one) => one.trackId)).toEqual([0])
  })

  const meters: [MeterName, string, NoteLengthCode, number | null][] = [
    ['4/4', 'X.mm x.mm X.mm x.x.', 's', null],
    ['4/4', 'X.m Xxm m.X mmm', 'e', 3],
    ['4/4', 'X.mXxm m.Xmmm X.mXxm m.Xmmm', 's', 3],
    ['3/4', 'X.mm x.mm X.mm', 's', null],
    ['6/8', 'XmmXmm', 'e', null],
    ['12/8', 'XmmXmmX.mXmm', 'e', null],
    ['7/8', 'X.mm x.mm X.mm X.', 's', null],
    ['5/4', 'x.x. x.x. xxxx X... X...', 's', null],
    ['5/16', 'XmmXm', 's', null],
    ['5/32', 'XmmXm', 't', null],
  ]
  it.each(meters)(
    '%s: %s keeps the song checks in all three, one undo each',
    (meter, text, length, tuplet) => {
      load(meter, 8, () => riffBar(text, length, tuplet))
      const before = JSON.stringify([Song.tracks, Song.measures])
      for (const offer of riffOffers(riffOf(0, { first: 0, last: 7 }), 150)) {
        for (const density of ['sparse', 'written', 'busy'] as const) {
          const options = { ...DEFAULT_FILL_OPTIONS, density, intro: true, ending: true }
          expect(fillDrums(offer.source, { first: 0, last: 7 }, options)?.filled, offer.id).toBe(8)
          expect(takeSongInvariantFailures()).toEqual([])
          undoHistory.undo()
          expect(JSON.stringify([Song.tracks, Song.measures])).toBe(before)
        }
        for (let index = 0; index < 8; index += 1)
          for (const size of ['small', 'big'] as const)
            for (const bar of [
              offer.source.bar(index, index, meter),
              offer.source.fill(size, index, index, meter),
            ])
              bar!.forEach((hits) => expect(handsOn(hits)).toBeLessThanOrEqual(2))
      }
    },
  )
})
