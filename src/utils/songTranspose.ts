/**
 * Transposing a song for a singer (audit Big win 40): chord names, key signatures and the
 * capo that keeps open chord shapes. Pure.
 */

const SHARPS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
const FLATS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B']
const LETTERS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }

/** Pitch class of a note name ("F#", "Bb"), or null. */
export function pitchClassOf(name: string): number | null {
  const match = /^([A-Ga-g])([#b♯♭]*)$/.exec(name)
  if (match == null) return null
  let pc = LETTERS[match[1].toUpperCase()]
  for (const sign of match[2]) pc += sign === '#' || sign === '♯' ? 1 : -1
  return ((pc % 12) + 12) % 12
}

/** A note name for a pitch class, with sharps or flats. */
export function noteNameOf(pc: number, flats: boolean): string {
  const index = ((pc % 12) + 12) % 12
  return (flats ? FLATS : SHARPS)[index]
}

/**
 * A chord name moved by `semitones` ("Am7" → "Bm7", "C/E" → "D/F#"); `flats` spells the new
 * roots with flats. Names it can't read come back unchanged.
 */
export function transposeChordName(name: string, semitones: number, flats: boolean): string {
  const match = /^([A-Ga-g][#b♯♭]*)(.*?)(?:\/([A-Ga-g][#b♯♭]*))?$/.exec(name.trim())
  if (match == null) return name
  const root = pitchClassOf(match[1])
  if (root == null) return name
  const bass = match[3] != null ? pitchClassOf(match[3]) : null
  if (match[3] != null && bass == null) return name
  const moved = noteNameOf(root + semitones, flats) + match[2]
  return bass == null ? moved : `${moved}/${noteNameOf(bass + semitones, flats)}`
}

/** A key signature (fifths, −7…7) moved by `semitones`, with at most six accidentals. */
export function transposeKeyFifths(fifths: number, semitones: number): number {
  let moved = (((fifths + 7 * semitones) % 12) + 12) % 12
  if (moved > 6) moved -= 12
  // F# major and Gb major are the same key: keep the side the song was on.
  if (moved === 6 && fifths < 0) moved = -6
  return moved
}

/** "G major", "E minor" for a key signature. */
export function keyLabel(fifths: number, minor: boolean): string {
  const tonic = fifths * 7 + (minor ? 9 : 0)
  return `${noteNameOf(tonic, fifths < 0)} ${minor ? 'minor' : 'major'}`
}

/** Chords with an open-position shape in standard tuning (the ones a capo is for). */
const OPEN_SHAPES = new Set([
  'C',
  'A',
  'G',
  'E',
  'D',
  'Am',
  'Em',
  'Dm',
  'A7',
  'B7',
  'C7',
  'D7',
  'E7',
  'G7',
  'Am7',
  'Dm7',
  'Em7',
  'Amaj7',
  'Cmaj7',
  'Dmaj7',
  'Fmaj7',
  'Gmaj7',
  'Asus4',
  'Dsus4',
  'Esus4',
  'Asus2',
  'Dsus2',
  'Csus2',
  'Gsus4',
  'A5',
  'D5',
  'E5',
  'G5',
  'Cadd9',
  'E7sus4',
  'A7sus4',
  'Am6',
  'D6',
])

/** The shape played for a sounding chord with a capo on `capo`: the name `capo` semitones lower. */
export function shapeName(chord: string, capo: number): string {
  // Shapes are named with sharps (no open shape has a flat root).
  return transposeChordName(chord.split('/')[0], -capo, false)
}

export interface CapoSuggestion {
  capo: number
  /** How many of the chords (counted by occurrence) are open shapes with it. */
  openChords: number
  total: number
  /** The distinct shapes played, in order of appearance. */
  shapes: string[]
}

/**
 * The capo (0…`maxCapo`) under which the most of `chords` (sounding names, one per
 * occurrence) are open shapes; the lower capo wins a tie.
 */
export function suggestCapo(chords: readonly string[], maxCapo = 7): CapoSuggestion {
  let best: CapoSuggestion = { capo: 0, openChords: -1, total: chords.length, shapes: [] }
  for (let capo = 0; capo <= maxCapo; capo += 1) {
    const shapes = chords.map((chord) => shapeName(chord, capo))
    const openChords = shapes.filter((shape) => OPEN_SHAPES.has(shape)).length
    if (openChords > best.openChords) {
      best = { capo, openChords, total: chords.length, shapes: [...new Set(shapes)] }
    }
  }
  return best
}
