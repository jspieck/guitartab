import { describe, expect, it } from 'vitest'
import type { ChordLineEntry, MeasureMetaInfo } from '../src/types/song'
import {
  barPosition,
  barStarts,
  chordLineAt,
  chordLineOf,
  chordNamesPerBar,
  chordSpans,
  hasChordLine,
  placeChord,
  removeChord,
  resizeChord,
  type ChordLineChange,
} from '../src/utils/chordLine'
import { MOODS, substitutions } from '../src/utils/chordSubstitutions'
import { parseChordName } from '../src/utils/musicTheory'

/** `| Am F | | C |`: a chord on each half of the bar, `.` = none there. */
function song(text: string, numerator = 4): MeasureMetaInfo[] {
  return text.split('|').map((bar) => {
    const chords: ChordLineEntry[] = bar
      .trim()
      .split(/\s+/)
      .flatMap((name, i) => (name && name !== '.' ? [{ tick: i * 32, name }] : []))
    const meta = { numerator, denominator: 4 } as MeasureMetaInfo
    return chords.length > 0 ? { ...meta, chords } : meta
  })
}

/** The line after a change, as `name@start-end` in beats. */
function after(metas: MeasureMetaInfo[], change: ChordLineChange): string {
  const changed = metas.map((meta, bar) => {
    const chords = change.get(bar)
    return chords ? { ...meta, chords: chords.length > 0 ? chords : undefined } : meta
  })
  return chordSpans(changed)
    .map(({ name, start, end }) => `${name}@${start / 16}-${end / 16}`)
    .join(' ')
}

describe('chord line', () => {
  it('a chord lasts until the next one, over bar lines', () => {
    expect(after(song('Am | . F | | C'), new Map())).toBe('Am@0-6 F@6-12 C@12-16')
    expect(hasChordLine(song('|'))).toBe(false)
  })

  it('finds the chord sounding at a place', () => {
    const metas = song('| Am F | | C')
    expect(chordLineAt(metas, 0, 0)).toBeNull()
    expect(chordLineAt(metas, 1, 31)?.name).toBe('Am')
    expect(chordLineAt(metas, 1, 32)?.name).toBe('F')
    expect(chordLineAt(metas, 1, 32, true)?.name).toBe('Am')
    expect(chordLineAt(metas, 2, 10)).toEqual({ bar: 1, tick: 32, name: 'F' })
    expect(chordLineAt(metas, 3, 0, true)?.name).toBe('F')
  })

  it('counts positions through bars of different lengths', () => {
    const starts = barStarts([...song('|', 3), ...song('|')])
    expect(starts).toEqual([0, 48, 96, 160, 224])
    expect(barPosition(starts, 100)).toEqual({ bar: 2, tick: 4 })
    expect(barPosition(starts, 224)).toEqual({ bar: 3, tick: 64 })
  })

  it('writes a chord up to the next one, or with its own length', () => {
    const metas = song('Am | | C | ')
    expect(after(metas, placeChord(metas, 64, 'F'))).toBe('Am@0-4 F@4-8 C@8-16')
    expect(after(metas, placeChord(metas, 32, 'F', 64))).toBe('Am@0-2 F@2-4 Am@4-8 C@8-16')
    expect(after(metas, placeChord(metas, 0, 'Em'))).toBe('Em@0-8 C@8-16')
    // where nothing sounded before, silence follows
    const empty = song('| | ')
    expect(after(empty, placeChord(empty, 64, 'F', 128))).toBe('F@4-8 N.C.@8-12')
  })

  it('deleting a chord lets the one before carry on', () => {
    const metas = song('Am | F | C')
    expect(after(metas, removeChord(metas, 64))).toBe('Am@0-8 C@8-12')
    expect(after(metas, removeChord(metas, 0))).toBe('F@4-8 C@8-12')
    // silence isn't left in front of the first chord
    const silent = song('Am | N.C. | C')
    expect(after(silent, removeChord(silent, 0))).toBe('C@8-12')
  })

  it('changing the length moves the next chord; at the end silence follows', () => {
    const metas = song('Am | F | C | G')
    expect(after(metas, resizeChord(metas, 0, 48))).toBe('Am@0-3 F@3-8 C@8-12 G@12-16')
    expect(after(metas, resizeChord(metas, 0, 96))).toBe('Am@0-6 F@6-8 C@8-12 G@12-16')
    expect(after(metas, resizeChord(metas, 0, 128))).toBe('Am@0-8 C@8-12 G@12-16')
    expect(after(metas, resizeChord(metas, 0, 160))).toBe('Am@0-10 C@10-12 G@12-16')
    expect(after(metas, resizeChord(metas, 192, 224))).toBe('Am@0-4 F@4-8 C@8-12 G@12-14 N.C.@14-16')
    expect(resizeChord(metas, 0, 64).size).toBe(0)
    expect(after(metas, resizeChord(metas, 0, 9999))).toBe('Am@0-16')
  })

  it('keeps chords past the end of a shortened bar, without reading them', () => {
    const metas = song('Am | F C')
    metas[1].numerator = 2
    expect(chordSpans(metas).map(({ name }) => name)).toEqual(['Am', 'F'])
    const change = placeChord(metas, 64, 'G')
    expect(change.get(1)).toEqual([
      { tick: 0, name: 'G' },
      { tick: 32, name: 'C' },
    ])
  })

  it('makes a line from names, without repeating the same chord', () => {
    const metas = song('G | | ')
    const names = [[{ tick: 0, name: 'Am' }], [{ tick: 0, name: 'Am' }], [{ tick: 32, name: 'F' }]]
    expect(after(metas, chordLineOf(metas, names))).toBe('Am@0-10 F@10-12')
    expect(after(metas, chordLineOf(metas, []))).toBe('')
    expect(chordNamesPerBar(song('Am F | N.C. | '))).toEqual([['Am', 'F'], [], []])
  })
})

describe('chords to try instead', () => {
  const C = { tonic: 0, minor: false }
  const names = (chord: string, mood: 'darker' | 'jazzier' | 'tension') =>
    substitutions(parseChordName(chord)!, mood, C).map(({ name }) => name)

  it('has ideas for every mood, all of them chords, none the chord itself', () => {
    for (const chord of ['C', 'Am', 'G7', 'Bdim', 'Dsus4', 'E5', 'Cmaj7', 'F#m7b5'])
      for (const { id } of MOODS) {
        const ideas = names(chord, id)
        expect(ideas.length, `${chord} ${id}`).toBeGreaterThan(0)
        expect(ideas).not.toContain(chord)
        expect(ideas.every((name) => parseChordName(name) != null)).toBe(true)
      }
  })

  it('knows the usual ones', () => {
    expect(names('C', 'darker')).toContain('Am')
    expect(names('G7', 'jazzier')).toContain('C#7')
    expect(names('Am', 'tension')).toContain('E7')
  })
})
