import { describe, expect, it } from 'vitest'
import {
  appendChord,
  chordCompletions,
  chordTokenAt,
  completeChordAt,
  guessKey,
  keyChords,
  keyName,
  removeLastChord,
} from '../src/services/jam/chordPalette'
import { parseProgression } from '../src/services/jam/chordProgression'

const names = (chords: { name: string }[]) => chords.map((chord) => chord.name)

describe('chord palette', () => {
  it('lists the chords of a key, spelled the way the key is written', () => {
    expect(names(keyChords({ tonic: 7, minor: false }).diatonic)).toEqual([
      'G',
      'Am',
      'Bm',
      'C',
      'D',
      'Em',
      'F#dim',
    ])
    expect(names(keyChords({ tonic: 9, minor: true }).diatonic)).toEqual([
      'Am',
      'Bdim',
      'C',
      'Dm',
      'Em',
      'F',
      'G',
    ])
    expect(names(keyChords({ tonic: 5, minor: false }).diatonic)).toEqual([
      'F',
      'Gm',
      'Am',
      'Bb',
      'C',
      'Dm',
      'Edim',
    ])
    expect(names(keyChords({ tonic: 4, minor: true }).diatonic)).toEqual([
      'Em',
      'F#dim',
      'G',
      'Am',
      'Bm',
      'C',
      'D',
    ])
    expect(keyChords({ tonic: 0, minor: false }).diatonic.map((chord) => chord.degree)).toEqual([
      'I',
      'ii',
      'iii',
      'IV',
      'V',
      'vi',
      'vii°',
    ])
    expect(keyName({ tonic: 10, minor: false })).toBe('Bb major')
    expect(keyName({ tonic: 6, minor: true })).toBe('F# minor')
  })

  it('offers common chords from outside the key, sevenths first for the blues', () => {
    expect(names(keyChords({ tonic: 0, minor: false }).extra)).toEqual(['G7', 'Bb', 'Fm', 'D7'])
    expect(names(keyChords({ tonic: 9, minor: true }).extra)).toEqual(['E', 'E7', 'D', 'Am7'])
    expect(names(keyChords({ tonic: 4, minor: false }, { blues: true }).extra).slice(0, 3)).toEqual([
      'E7',
      'A7',
      'B7',
    ])
    // No chord twice (V7 is both a blues chord and a common extra).
    const extra = names(keyChords({ tonic: 4, minor: false }, { blues: true }).extra)
    expect(new Set(extra).size).toBe(extra.length)
  })

  it('guesses the key from the first chord', () => {
    expect(guessKey(parseProgression('Am F C G').bars)).toEqual({ tonic: 9, minor: true })
    expect(guessKey(parseProgression('| D | G A |').bars)).toEqual({ tonic: 2, minor: false })
    expect(guessKey([])).toBeNull()
  })
})

describe('chord suggestions while typing', () => {
  const aMinor = { tonic: 9, minor: true }

  it('finds the chord name at the caret', () => {
    expect(chordTokenAt('Am F', 4)).toEqual({ start: 3, end: 4, text: 'F' })
    expect(chordTokenAt('| Am | F', 4)).toEqual({ start: 2, end: 4, text: 'Am' })
    expect(chordTokenAt('Am F ', 5)).toBeNull()
    expect(chordTokenAt('(Am F) x2', 9)).toBeNull()
  })

  it('completes a root with the key’s chords first', () => {
    expect(chordCompletions('E', aMinor).slice(0, 3)).toEqual(['Em', 'E7', 'E'])
    expect(chordCompletions('d', aMinor)[0]).toBe('Dm')
    expect(chordCompletions('Am', aMinor).slice(0, 2)).toEqual(['Am', 'Am7'])
    expect(chordCompletions('F#', { tonic: 7, minor: false })[0]).toBe('F#dim')
    expect(chordCompletions('Bb', { tonic: 5, minor: false })[0]).toBe('Bb')
    // In a flat key the flat root comes up without typing the accidental.
    expect(chordCompletions('B', { tonic: 5, minor: false })).toContain('Bb')
    expect(chordCompletions('B', aMinor)).not.toContain('Bb')
    expect(chordCompletions('H', aMinor)).toEqual([])
    expect(chordCompletions('x2', aMinor)).toEqual([])
    expect(chordCompletions('E', aMinor, 3)).toHaveLength(3)
    for (const name of chordCompletions('C', aMinor)) expect(parseProgression(name).errors).toEqual([])
  })

  it('completes a slash chord with chord tones and the key’s notes', () => {
    expect(chordCompletions('C/', aMinor).slice(0, 2)).toEqual(['C/E', 'C/G'])
    expect(chordCompletions('G/B', { tonic: 7, minor: false })).toEqual(['G/B'])
  })

  it('replaces the typed name and puts the caret after it', () => {
    expect(completeChordAt('Am F E', 6, 'E7')).toEqual({ text: 'Am F E7 ', caret: 8 })
    expect(completeChordAt('Am d | G', 4, 'Dm')).toEqual({ text: 'Am Dm | G', caret: 6 })
    expect(completeChordAt('Am ', 3, 'F')).toEqual({ text: 'Am F ', caret: 5 })
  })
})

describe('editing the progression by clicks', () => {
  it('adds a chord as the next bar', () => {
    expect(appendChord('', 'Am').text).toBe('Am ')
    expect(appendChord('Am ', 'F').text).toBe('Am F ')
    expect(appendChord('| Am | F |', 'C').text).toBe('| Am | F | C |')
    expect(appendChord('| Am | F', 'C').text).toBe('| Am | F | C |')
    expect(
      parseProgression(appendChord('| Am | F', 'C').text).bars.map((bar) => bar.map((c) => c.name)),
    ).toEqual([['Am'], ['F'], ['C']])
  })

  it('removes the last chord', () => {
    expect(removeLastChord('Am F C ')).toBe('Am F')
    expect(removeLastChord('| Am | F |')).toBe('| Am |')
    expect(removeLastChord('| Am |')).toBe('')
    expect(removeLastChord('')).toBe('')
  })
})
