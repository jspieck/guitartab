import { describe, expect, it } from 'vitest'
import {
  chordOverlay,
  diatonicStep,
  harmonyPitch,
  keyFromSignature,
  keyName,
  keyOverlay,
  nextChordSuggestions,
  overlayDots,
  parseChordName,
} from '../src/utils/musicTheory'

const C = { tonic: 0, minor: false }
const Am = { tonic: 9, minor: true }
const chord = (name: string) => parseChordName(name)!
const names = (list: { name: string }[]) => list.map((one) => one.name)

describe('keys', () => {
  it('reads a key signature', () => {
    expect(keyFromSignature(0, false)).toEqual(C)
    expect(keyFromSignature(0, true)).toEqual(Am)
    expect(keyName(keyFromSignature(-3, false))).toBe('Eb major')
    expect(keyName(keyFromSignature(3, true))).toBe('F# minor')
  })
})

describe('the fretboard overlay', () => {
  it('names the scale of the key and its notes', () => {
    expect(keyOverlay(C, 'scale')).toMatchObject({ root: 0, label: 'C major scale' })
    const pentatonic = keyOverlay(Am, 'pentatonic')
    expect(pentatonic.label).toBe('A minor pentatonic')
    expect([...pentatonic.pitchClasses].sort((a, b) => a - b)).toEqual([0, 2, 4, 7, 9])
    expect(keyOverlay(Am, 'blues').pitchClasses).toContain(3) // the blue note, E♭
    expect(keyOverlay(C, 'blues').label).toBe('C major blues')
  })

  it('takes a chord’s tones, a slash chord’s bass included', () => {
    const overlay = chordOverlay(chord('Am7/G'))
    expect(overlay.root).toBe(9)
    expect([...overlay.pitchClasses].sort((a, b) => a - b)).toEqual([0, 4, 7, 9])
    expect(overlay.label).toBe('Am7/G arpeggio')
  })

  it('finds the notes on the neck, from the capo up', () => {
    const dots = overlayDots(keyOverlay(Am, 'pentatonic'), [40, 45, 50, 55, 59, 64], 0)
    const lowE = dots.filter((dot) => dot.string === 0).map((dot) => dot.neckFret)
    expect(lowE).toEqual([0, 3, 5, 8, 10, 12, 15, 17, 20, 22, 24])
    expect(dots.find((dot) => dot.string === 0 && dot.neckFret === 5)?.root).toBe(true)
    const withCapo = overlayDots(keyOverlay(Am, 'pentatonic'), [40, 45, 50, 55, 59, 64], 3)
    expect(Math.min(...withCapo.map((dot) => dot.neckFret))).toBe(3)
  })
})

describe('harmony in the key', () => {
  it('moves along the scale, so thirds are major or minor as the key has them', () => {
    expect(diatonicStep(60, 2, C)).toBe(64) // C → E, major third
    expect(diatonicStep(64, 2, C)).toBe(67) // E → G, minor third
    expect(diatonicStep(71, 2, C)).toBe(74) // B → D, over the octave
    expect(diatonicStep(60, -2, C)).toBe(57) // C → A below
    expect(diatonicStep(67, 2, Am)).toBe(71) // G → B in A minor
  })

  it('moves a note outside the key like the scale note below it', () => {
    expect(diatonicStep(61, 2, C)).toBe(65) // C♯ → F, like C → E plus a half step
  })

  it('gives thirds, sixths and octaves above and below', () => {
    expect(harmonyPitch(60, 'third', 1, C)).toBe(64)
    expect(harmonyPitch(60, 'sixth', 1, C)).toBe(69)
    expect(harmonyPitch(69, 'third', -1, C)).toBe(65)
    expect(harmonyPitch(64, 'sixth', -1, C)).toBe(55)
    expect(harmonyPitch(60, 'octave', -1, C)).toBe(48)
  })
})

describe('chords that come next', () => {
  it('suggests chords to start with', () => {
    expect(names(nextChordSuggestions(null, C))).toEqual(['C', 'Am', 'F', 'G'])
    expect(names(nextChordSuggestions(null, Am))).toEqual(['Am', 'F', 'Dm', 'G'])
  })

  it('follows common moves from the chord before', () => {
    expect(names(nextChordSuggestions(chord('G'), C))[0]).toBe('C')
    expect(names(nextChordSuggestions(chord('G7'), C))).toEqual(['C', 'Am'])
    expect(names(nextChordSuggestions(chord('Dm'), C))[0]).toBe('G')
    expect(names(nextChordSuggestions(chord('E'), Am))[0]).toBe('Am')
  })

  it('resolves a dominant seventh from outside the key a fifth down', () => {
    expect(nextChordSuggestions(chord('E7'), C)[0]).toEqual({ name: 'Am', degree: 'vi' })
    expect(nextChordSuggestions(chord('D7'), C)[0]).toEqual({ name: 'G', degree: 'V' })
  })

  it('spells with the key’s accidentals and never repeats the chord before', () => {
    const inEb = names(nextChordSuggestions(chord('Eb'), keyFromSignature(-3, false)))
    expect(inEb).toEqual(['Ab', 'Bb', 'Cm', 'Fm', 'Gm'])
    expect(inEb).not.toContain('Eb')
  })
})
