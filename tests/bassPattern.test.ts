import { describe, expect, it } from 'vitest'
import { parseChordName } from '../src/utils/musicTheory'
import {
  bassLine,
  beatTicksOf,
  lowBass,
  type BarChords,
  type BassStyle,
} from '../src/services/writing/bassPattern'

const chord = (name: string) => parseChordName(name)!
const bar = (changes: [number, string | null][], ticks = 64, beatTicks = 16): BarChords => ({
  ticks,
  beatTicks,
  changes: changes.map(([at, name]) => ({ at, chord: name == null ? null : chord(name) })),
})
const line = (bars: BarChords[], style: BassStyle) =>
  bassLine(bars, style).map((events) => events.map((event) => [event.ticks, event.pitch]))

const [C2, E1, G1, A1] = [36, 28, 31, 33]

describe('bass lines from chords', () => {
  it('keeps the bass in the lowest octave of a 4-string bass', () => {
    expect(lowBass(0)).toBe(C2)
    expect(lowBass(4)).toBe(E1)
    expect(lowBass(3)).toBe(39)
  })

  it('holds the roots', () => {
    expect(line([bar([[0, 'C']]), bar([[0, 'C/E']])], 'roots')).toEqual([[[64, C2]], [[64, E1]]])
  })

  it('plays root and fifth, two beats each', () => {
    expect(line([bar([[0, 'C']])], 'rootFifth')).toEqual([
      [
        [32, C2],
        [32, C2 + 7],
      ],
    ])
    // 3/4: the half bar left over is one beat, a note of its own
    expect(line([bar([[0, 'Am']], 48)], 'rootFifth')).toEqual([
      [
        [32, A1],
        [16, A1 + 7],
      ],
    ])
  })

  it('walks up the chord and into the next one by a half step', () => {
    expect(line([bar([[0, 'C']]), bar([[0, 'G']])], 'walking')).toEqual([
      [
        [16, C2],
        [16, C2 + 4],
        [16, C2 + 7],
        [16, G1 + 1],
      ],
      [
        [16, G1],
        [16, G1 + 4],
        [16, G1 + 7],
        [16, G1 + 12],
      ],
    ])
    // the same bass next: no approach note
    expect(line([bar([[0, 'Am']]), bar([[0, 'Am']])], 'walking')[0]).toEqual([
      [16, A1],
      [16, A1 + 3],
      [16, A1 + 7],
      [16, A1 + 12],
    ])
  })

  it('splits a bar between its chords', () => {
    expect(
      line(
        [
          bar([
            [0, 'C'],
            [32, 'G'],
          ]),
        ],
        'walking',
      ),
    ).toEqual([
      [
        [16, C2],
        [16, G1 + 1],
        [16, G1],
        [16, G1 + 4],
      ],
    ])
    expect(
      line(
        [
          bar([
            [0, 'C'],
            [32, 'G'],
          ]),
        ],
        'rootFifth',
      ),
    ).toEqual([
      [
        [32, C2],
        [32, G1],
      ],
    ])
  })

  it('rests before the first chord and on N.C.', () => {
    expect(
      line(
        [
          bar([]),
          bar([
            [16, 'C'],
            [48, null],
          ]),
        ],
        'roots',
      ),
    ).toEqual([
      [[64, null]],
      [
        [16, null],
        [32, C2],
        [16, null],
      ],
    ])
  })

  it('counts compound meters in dotted quarters', () => {
    expect(beatTicksOf(6, 8)).toBe(24)
    expect(beatTicksOf(3, 8)).toBe(8)
    expect(beatTicksOf(4, 4)).toBe(16)
    expect(line([bar([[0, 'D']], 48, 24)], 'walking')).toEqual([
      [
        [24, 38],
        [24, 42],
      ],
    ])
  })

  it('lengthens the last note with what is left of a beat', () => {
    expect(
      line(
        [
          bar([
            [0, 'C'],
            [40, 'F'],
          ]),
        ],
        'walking',
      )[0],
    ).toEqual([
      [16, C2],
      [24, 30],
      [24, 29],
    ])
  })
})
