import { describe, expect, it } from 'vitest'
import {
  keyLabel,
  shapeName,
  suggestCapo,
  transposeChordName,
  transposeKeyFifths,
} from '../src/utils/songTranspose'

describe('song transposition', () => {
  it('moves chord names, slash basses included, spelled for the new key', () => {
    expect(transposeChordName('Am7', 2, false)).toBe('Bm7')
    expect(transposeChordName('C/E', 2, false)).toBe('D/F#')
    expect(transposeChordName('F#m7b5', -1, true)).toBe('Fm7b5')
    expect(transposeChordName('G', 1, true)).toBe('Ab')
    expect(transposeChordName('N.C.', 3, false)).toBe('N.C.')
  })

  it('moves key signatures with at most six accidentals', () => {
    expect(transposeKeyFifths(0, 2)).toBe(2) // C → D
    expect(transposeKeyFifths(1, -2)).toBe(-1) // G → F
    expect(transposeKeyFifths(-3, 1)).toBe(4) // Eb → E
    expect(transposeKeyFifths(-1, 1)).toBe(-6) // F → Gb, staying on the flat side
    expect(transposeKeyFifths(5, 1)).toBe(0) // B → C
    expect(transposeKeyFifths(-5, -1)).toBe(0) // Db → C
    expect(keyLabel(2, false)).toBe('D major')
    expect(keyLabel(-3, true)).toBe('C minor')
    expect(keyLabel(1, true)).toBe('E minor')
  })

  it('suggests the lowest capo that turns the chords into open shapes', () => {
    // Bb Eb F: capo 1 gives A D E, capo 3 gives G C D; the lower one wins.
    const suggestion = suggestCapo(['Bb', 'Eb', 'F', 'Bb'])
    expect(suggestion).toMatchObject({ capo: 1, openChords: 4, total: 4, shapes: ['A', 'D', 'E'] })
    expect(suggestCapo(['G', 'C', 'D']).capo).toBe(0)
    expect(shapeName('C#m/G#', 4)).toBe('Am')
  })
})
