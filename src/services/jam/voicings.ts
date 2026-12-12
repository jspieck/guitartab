import Song, { type Chord } from '../../stores/song'
import type { ChordQuality, ParsedChord } from './chordProgression'

/**
 * Guitar chord shapes for the jam tracks: frets by string, lowest string first (0 = low E),
 * -1 = not played. Standard tuning. Common open chords where they exist, otherwise the
 * E-shape or A-shape barre chord moved to the root, whichever sits lower on the neck.
 * Extensions the tables don't have (9, 11, 13, 6, add9) use the chord they extend.
 */
export type Voicing = number[]

export const GUITAR_TUNING = [40, 45, 50, 55, 59, 64]

const OPEN: Record<string, Voicing> = {
  C: [-1, 3, 2, 0, 1, 0],
  A: [-1, 0, 2, 2, 2, 0],
  G: [3, 2, 0, 0, 0, 3],
  E: [0, 2, 2, 1, 0, 0],
  D: [-1, -1, 0, 2, 3, 2],
  Am: [-1, 0, 2, 2, 1, 0],
  Em: [0, 2, 2, 0, 0, 0],
  Dm: [-1, -1, 0, 2, 3, 1],
  A7: [-1, 0, 2, 0, 2, 0],
  B7: [-1, 2, 1, 2, 0, 2],
  C7: [-1, 3, 2, 3, 1, 0],
  D7: [-1, -1, 0, 2, 1, 2],
  E7: [0, 2, 0, 1, 0, 0],
  G7: [3, 2, 0, 0, 0, 1],
  Am7: [-1, 0, 2, 0, 1, 0],
  Dm7: [-1, -1, 0, 2, 1, 1],
  Em7: [0, 2, 0, 0, 0, 0],
  Amaj7: [-1, 0, 2, 1, 2, 0],
  Cmaj7: [-1, 3, 2, 0, 0, 0],
  Dmaj7: [-1, -1, 0, 2, 2, 2],
  Fmaj7: [-1, -1, 3, 2, 1, 0],
  Gmaj7: [3, 2, 0, 0, 0, 2],
  Asus4: [-1, 0, 2, 2, 3, 0],
  Dsus4: [-1, -1, 0, 2, 3, 3],
  Esus4: [0, 2, 2, 2, 0, 0],
  Asus2: [-1, 0, 2, 2, 0, 0],
  Dsus2: [-1, -1, 0, 2, 3, 0],
}

/** Barre shapes relative to the root fret: root on the low E string. */
const E_SHAPES: Partial<Record<ChordQuality | 'dim7', Voicing>> = {
  major: [0, 2, 2, 1, 0, 0],
  minor: [0, 2, 2, 0, 0, 0],
  dominant7: [0, 2, 0, 1, 0, 0],
  major7: [0, -1, 1, 1, 0, -1],
  minor7: [0, 2, 0, 0, 0, 0],
  sus4: [0, 2, 2, 2, 0, 0],
  power: [0, 2, 2, -1, -1, -1],
  diminished: [0, 1, 2, 0, -1, -1],
  dim7: [0, 1, 2, 0, 2, 0],
  halfDiminished: [0, 1, 0, 0, -1, -1],
  augmented: [0, 3, 2, 1, 1, 0],
}

/** Barre shapes relative to the root fret: root on the A string. */
const A_SHAPES: Partial<Record<ChordQuality | 'dim7', Voicing>> = {
  major: [-1, 0, 2, 2, 2, 0],
  minor: [-1, 0, 2, 2, 1, 0],
  dominant7: [-1, 0, 2, 0, 2, 0],
  major7: [-1, 0, 2, 1, 2, 0],
  minor7: [-1, 0, 2, 0, 1, 0],
  sus4: [-1, 0, 2, 2, 3, 0],
  sus2: [-1, 0, 2, 2, 0, 0],
  power: [-1, 0, 2, 2, -1, -1],
  diminished: [-1, 0, 1, 2, 1, -1],
  dim7: [-1, 0, 1, 2, 1, 2],
  halfDiminished: [-1, 0, 1, 0, 1, -1],
  augmented: [-1, 0, 3, 2, 2, 1],
}

const CANONICAL_SUFFIX: Record<ChordQuality, string> = {
  major: '',
  minor: 'm',
  power: '5',
  dominant7: '7',
  major7: 'maj7',
  minor7: 'm7',
  sus4: 'sus4',
  sus2: 'sus2',
  diminished: 'dim',
  halfDiminished: 'm7b5',
  augmented: 'aug',
}

const SHARP_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
const FLAT_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B']

function shapeKey(chord: ParsedChord): ChordQuality | 'dim7' {
  if (chord.quality === 'diminished' && chord.intervals.includes(9)) return 'dim7'
  // 7sus4 has a 7th but the sus4 shape is close enough.
  return chord.quality
}

function moved(shape: Voicing, fret: number): Voicing {
  return shape.map((relative) => (relative < 0 ? -1 : relative + fret))
}

/** The built-in voicing of a chord; `power` asks for a power chord (root, 5th, octave). */
export function builtInVoicing(chord: ParsedChord, { power = false } = {}): Voicing {
  const key = power ? 'power' : shapeKey(chord)
  if (!power) {
    const suffix = key === 'dim7' ? 'dim7' : CANONICAL_SUFFIX[key]
    for (const names of [SHARP_NAMES, FLAT_NAMES]) {
      const open = OPEN[`${names[chord.root]}${suffix}`]
      if (open != null) return [...open]
    }
  }
  const onE = (chord.root - 4 + 12) % 12
  const onA = (chord.root - 9 + 12) % 12
  const eShape = E_SHAPES[key]
  const aShape = A_SHAPES[key]
  // Power chords low on the neck: the E string up to the 7th fret.
  const preferE = power ? onE <= 7 : onE <= onA
  if (eShape != null && (preferE || aShape == null)) return moved(eShape, onE)
  if (aShape != null) return moved(aShape, onA)
  return moved(E_SHAPES.major as Voicing, onE)
}

/** A chord from the song's chord library as a voicing, if it has at least two notes. */
export function libraryVoicing(library: Map<string, Chord> | undefined, name: string): Voicing | null {
  const chord = library?.get(name)
  if (chord == null || chord.frets.length !== 6) return null
  // Library frets are stored highest string first.
  const voicing = [...chord.frets].reverse().map((fret) => (fret == null || fret < 0 ? -1 : fret))
  return voicing.filter((fret) => fret >= 0).length >= 2 ? voicing : null
}

/** The chord diagram (`beat.chord`) for a voicing. */
export function chordDiagram(chord: ParsedChord, voicing: Voicing): Chord {
  const frets = [...voicing].reverse()
  return {
    ...Song.defaultChord(),
    name: chord.name,
    capo: 0,
    frets,
    fingers: frets.map(() => 0),
    chordRoot: SHARP_NAMES[chord.root],
    chordType: chord.suffix,
    display: true,
  }
}

/** The sounding strings of a voicing, lowest first: [string, fret]. */
export function playedStrings(voicing: Voicing): [number, number][] {
  const strings: [number, number][] = []
  voicing.forEach((fret, string) => {
    if (fret >= 0) strings.push([string, fret])
  })
  return strings
}
