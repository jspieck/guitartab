import { NOTE_NAMES, parseChordName, type ProgressionBar } from './chordProgression'

/**
 * Picking chords instead of typing them (Jam dialog): the chords that belong to a key, the
 * completions of a half-typed chord name, and inserting/removing chords in the progression
 * text. Pure, so the dialog only binds it.
 */

export interface MusicalKey {
  /** Pitch class of the tonic, 0 = C. */
  tonic: number
  minor: boolean
}

export interface PaletteChord {
  name: string
  /** Roman numeral of the chord in the key, e.g. "vi" or "♭VII". */
  degree: string
}

const SHARPS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
const FLATS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B']

/** Note names the way the key writes them: sharps in sharp keys, flats in flat keys. */
function spelling(key: MusicalKey): readonly string[] {
  const major = key.minor ? (key.tonic + 3) % 12 : key.tonic
  const fifths = (major * 7) % 12
  if (fifths === 0) return NOTE_NAMES
  // 6 = F# major / D# minor: written with sharps; Gb major is the same keys on a guitar.
  return fifths <= 6 ? SHARPS : FLATS
}

/** The key's name, e.g. "A minor" or "Bb major". */
export function keyName(key: MusicalKey): string {
  return `${spelling(key)[key.tonic]} ${key.minor ? 'minor' : 'major'}`
}

/** [semitones above the tonic, suffix, numeral] */
type Degree = [number, string, string]

const MAJOR: Degree[] = [
  [0, '', 'I'],
  [2, 'm', 'ii'],
  [4, 'm', 'iii'],
  [5, '', 'IV'],
  [7, '', 'V'],
  [9, 'm', 'vi'],
  [11, 'dim', 'vii°'],
]
const MAJOR_EXTRA: Degree[] = [
  [7, '7', 'V7'],
  [10, '', '♭VII'],
  [5, 'm', 'iv'],
  [2, '7', 'II7'],
]
const MINOR: Degree[] = [
  [0, 'm', 'i'],
  [2, 'dim', 'ii°'],
  [3, '', 'III'],
  [5, 'm', 'iv'],
  [7, 'm', 'v'],
  [8, '', 'VI'],
  [10, '', 'VII'],
]
const MINOR_EXTRA: Degree[] = [
  [7, '', 'V'],
  [7, '7', 'V7'],
  [5, '', 'IV'],
  [0, 'm7', 'i7'],
]
/** Blues and shuffle live on dominant sevenths. */
const BLUES_EXTRA: Degree[] = [
  [0, '7', 'I7'],
  [5, '7', 'IV7'],
  [7, '7', 'V7'],
]

function chordsOf(key: MusicalKey, degrees: Degree[]): PaletteChord[] {
  const names = spelling(key)
  return degrees.map(([step, suffix, degree]) => ({
    name: `${names[(key.tonic + step) % 12]}${suffix}`,
    degree,
  }))
}

/** The chords of a key (its seven triads) and a few common ones from outside it. */
export function keyChords(
  key: MusicalKey,
  options: { blues?: boolean } = {},
): {
  diatonic: PaletteChord[]
  extra: PaletteChord[]
} {
  const diatonic = chordsOf(key, key.minor ? MINOR : MAJOR)
  const extras = key.minor ? MINOR_EXTRA : MAJOR_EXTRA
  const extra = chordsOf(key, options.blues ? [...BLUES_EXTRA, ...extras] : extras)
  const seen = new Set<string>()
  return {
    diatonic,
    extra: extra.filter((chord) => !seen.has(chord.name) && seen.add(chord.name) != null),
  }
}

/** The key a progression most likely is in: its first chord taken as the tonic. */
export function guessKey(bars: ProgressionBar[]): MusicalKey | null {
  const first = bars[0]?.[0]
  if (first == null) return null
  const minor = first.quality === 'minor' || first.quality === 'minor7' || first.quality === 'halfDiminished'
  return { tonic: first.root, minor }
}

/** Suffixes offered while typing, the common ones first. */
const SUGGESTED_SUFFIXES = [
  '',
  'm',
  '7',
  'm7',
  'maj7',
  '5',
  'sus4',
  'sus2',
  'dim',
  'add9',
  '6',
  '9',
  'm7b5',
  'aug',
]

const CHORD_START = /^[A-Ga-g]/
const TOKEN_CHAR = /[^\s|()[\],%]/

export interface TextToken {
  start: number
  end: number
  text: string
}

/** The chord name the caret is in or right after (not `x2` or bar lines). */
export function chordTokenAt(text: string, caret: number): TextToken | null {
  let start = caret
  while (start > 0 && TOKEN_CHAR.test(text[start - 1])) start -= 1
  let end = caret
  while (end < text.length && TOKEN_CHAR.test(text[end])) end += 1
  const token = text.slice(start, end)
  if (token === '' || !CHORD_START.test(token)) return null
  return { start, end, text: token }
}

/**
 * Chord names that start with what was typed, the key's own chords first: "A" → A, Am, A7…;
 * "F#" → F#m, F#…; "G/" → G with the key's bass notes.
 */
export function chordCompletions(typed: string, key: MusicalKey, limit = 8): string[] {
  if (!CHORD_START.test(typed)) return []
  const partial = typed[0].toUpperCase() + typed.slice(1).replace('♯', '#').replace('♭', 'b')
  const inKey = new Map<string, number>()
  const { diatonic, extra } = keyChords(key, { blues: true })
  ;[...diatonic, ...extra].forEach((chord, i) => inKey.set(chord.name, i))

  const slash = partial.indexOf('/')
  const candidates = slash >= 0 ? slashCandidates(partial.slice(0, slash), key) : rootCandidates(partial, key)
  const score = (name: string) => inKey.get(name) ?? 100 + candidates.indexOf(name)
  return [...new Set(candidates)]
    .filter((name) => name.startsWith(partial) && parseChordName(name) != null)
    .sort((a, b) => score(a) - score(b))
    .slice(0, limit)
}

function rootCandidates(partial: string, key: MusicalKey): string[] {
  const letter = partial[0]
  const accidental = partial[1] === '#' || partial[1] === 'b' ? partial[1] : ''
  const names = spelling(key)
  // Without an accidental typed yet, the sharp or flat root only if the key uses it.
  const roots =
    accidental !== ''
      ? [letter + accidental]
      : [letter, ...names.filter((n) => n.length > 1 && n[0] === letter)]
  return roots.flatMap((root) => SUGGESTED_SUFFIXES.map((suffix) => root + suffix))
}

function slashCandidates(main: string, key: MusicalKey): string[] {
  const chord = parseChordName(main)
  if (chord == null) return []
  const names = spelling(key)
  // Chord tones first (inversions), then the key's scale.
  const scale = key.minor ? [0, 2, 3, 5, 7, 8, 10] : [0, 2, 4, 5, 7, 9, 11]
  const basses = [
    ...chord.intervals.slice(1).map((interval) => names[(chord.root + interval) % 12]),
    ...scale.map((step) => names[(key.tonic + step) % 12]),
  ].filter((bass) => bass !== names[chord.root])
  return basses.map((bass) => `${main}/${bass}`)
}

/** Replaces the chord name at the caret with `name`; returns the text and the caret after it. */
export function completeChordAt(text: string, caret: number, name: string): { text: string; caret: number } {
  const token = chordTokenAt(text, caret)
  if (token == null) return appendChord(text, name)
  const after = text.slice(token.end)
  const spaced = after.startsWith(' ') ? after : ` ${after}`
  const next = text.slice(0, token.start) + name + spaced
  return { text: next, caret: token.start + name.length + 1 }
}

/**
 * Adds a chord as the next bar: "Am F" → "Am F C"; with bar lines "| Am | F |" → "| Am | F | C |".
 */
export function appendChord(text: string, name: string): { text: string; caret: number } {
  const trimmed = text.trimEnd()
  let next: string
  if (trimmed === '') next = `${name} `
  else if (trimmed.includes('|')) next = `${trimmed.endsWith('|') ? trimmed : `${trimmed} |`} ${name} |`
  else next = `${trimmed} ${name} `
  return { text: next, caret: next.length }
}

/** Removes the last chord name (and the bar line after it): "| Am | F |" → "| Am |". */
export function removeLastChord(text: string): string {
  let last: number | null = null
  for (const match of text.matchAll(/[^\s|()[\],%]+/g)) {
    if (CHORD_START.test(match[0])) last = match.index ?? null
  }
  if (last == null) return ''
  const rest = text.slice(0, last).trimEnd()
  return rest === '|' ? '' : rest
}
