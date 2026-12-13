/**
 * Music theory shared by the writing helpers (audit Big win 44) and the jam (39): chord names
 * and their tones, keys and their spelling, scales, diatonic harmony and the chords that
 * commonly come next. Pure; the lazy chunk `music-theory` (vite.config.ts), so nothing here
 * may be imported by startup code.
 */

export const NOTE_NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'] as const

const LETTERS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }

/** Chord qualities by suffix: intervals above the root, in semitones. */
const QUALITIES: Record<string, { quality: ChordQuality; intervals: number[] }> = {
  '': { quality: 'major', intervals: [0, 4, 7] },
  M: { quality: 'major', intervals: [0, 4, 7] },
  maj: { quality: 'major', intervals: [0, 4, 7] },
  m: { quality: 'minor', intervals: [0, 3, 7] },
  min: { quality: 'minor', intervals: [0, 3, 7] },
  '-': { quality: 'minor', intervals: [0, 3, 7] },
  '5': { quality: 'power', intervals: [0, 7] },
  '7': { quality: 'dominant7', intervals: [0, 4, 7, 10] },
  '9': { quality: 'dominant7', intervals: [0, 4, 7, 10, 14] },
  '11': { quality: 'dominant7', intervals: [0, 4, 7, 10, 17] },
  '13': { quality: 'dominant7', intervals: [0, 4, 7, 10, 21] },
  maj7: { quality: 'major7', intervals: [0, 4, 7, 11] },
  M7: { quality: 'major7', intervals: [0, 4, 7, 11] },
  Δ: { quality: 'major7', intervals: [0, 4, 7, 11] },
  maj9: { quality: 'major7', intervals: [0, 4, 7, 11, 14] },
  m7: { quality: 'minor7', intervals: [0, 3, 7, 10] },
  min7: { quality: 'minor7', intervals: [0, 3, 7, 10] },
  '-7': { quality: 'minor7', intervals: [0, 3, 7, 10] },
  m9: { quality: 'minor7', intervals: [0, 3, 7, 10, 14] },
  m6: { quality: 'minor', intervals: [0, 3, 7, 9] },
  '6': { quality: 'major', intervals: [0, 4, 7, 9] },
  add9: { quality: 'major', intervals: [0, 4, 7, 14] },
  madd9: { quality: 'minor', intervals: [0, 3, 7, 14] },
  sus: { quality: 'sus4', intervals: [0, 5, 7] },
  sus4: { quality: 'sus4', intervals: [0, 5, 7] },
  sus2: { quality: 'sus2', intervals: [0, 2, 7] },
  '7sus4': { quality: 'sus4', intervals: [0, 5, 7, 10] },
  dim: { quality: 'diminished', intervals: [0, 3, 6] },
  '°': { quality: 'diminished', intervals: [0, 3, 6] },
  dim7: { quality: 'diminished', intervals: [0, 3, 6, 9] },
  '°7': { quality: 'diminished', intervals: [0, 3, 6, 9] },
  m7b5: { quality: 'halfDiminished', intervals: [0, 3, 6, 10] },
  ø: { quality: 'halfDiminished', intervals: [0, 3, 6, 10] },
  aug: { quality: 'augmented', intervals: [0, 4, 8] },
  '+': { quality: 'augmented', intervals: [0, 4, 8] },
}

export type ChordQuality =
  | 'major'
  | 'minor'
  | 'power'
  | 'dominant7'
  | 'major7'
  | 'minor7'
  | 'sus4'
  | 'sus2'
  | 'diminished'
  | 'halfDiminished'
  | 'augmented'

export interface ParsedChord {
  /** As typed (normalised: first letter upper case). */
  name: string
  /** Pitch class of the root, 0 = C. */
  root: number
  quality: ChordQuality
  /** Semitones above the root, root first. */
  intervals: number[]
  /** Pitch class the bass plays: the root, or the note after a slash. */
  bass: number
  /** The suffix as typed ("m7", "" for major). */
  suffix: string
}

function parseNote(text: string): { pc: number; rest: string } | null {
  const letter = LETTERS[text[0]?.toUpperCase() ?? '']
  if (letter == null) return null
  let pc = letter
  let index = 1
  while (text[index] === '#' || text[index] === 'b' || text[index] === '♯' || text[index] === '♭') {
    // "Bb" is B flat, but "Bbm" is too; a lone "b" after a letter is always a flat.
    pc += text[index] === '#' || text[index] === '♯' ? 1 : -1
    index += 1
  }
  return { pc: (pc + 12) % 12, rest: text.slice(index) }
}

/** A chord name ("Am7", "F#m7b5", "C/E"), or null when it isn't one. */
export function parseChordName(text: string): ParsedChord | null {
  const trimmed = text.trim()
  if (trimmed === '') return null
  const [main, bassText, ...more] = trimmed.split('/')
  if (more.length > 0) return null
  const root = parseNote(main)
  if (root == null) return null
  const known = QUALITIES[root.rest]
  if (known == null) return null
  let bass = root.pc
  if (bassText != null) {
    const parsedBass = parseNote(bassText)
    if (parsedBass == null || parsedBass.rest !== '') return null
    bass = parsedBass.pc
  }
  const name = trimmed[0].toUpperCase() + trimmed.slice(1)
  return {
    name,
    root: root.pc,
    quality: known.quality,
    intervals: [...known.intervals],
    bass,
    suffix: root.rest,
  }
}

// --- Keys --------------------------------------------------------------------------------

export interface MusicalKey {
  /** Pitch class of the tonic, 0 = C. */
  tonic: number
  minor: boolean
}

const SHARPS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
const FLATS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B']

const pcOf = (value: number) => ((value % 12) + 12) % 12

/** Note names the way the key writes them: sharps in sharp keys, flats in flat keys. */
export function keySpelling(key: MusicalKey): readonly string[] {
  const major = key.minor ? (key.tonic + 3) % 12 : key.tonic
  const fifths = (major * 7) % 12
  if (fifths === 0) return NOTE_NAMES
  // 6 = F# major / D# minor: written with sharps; Gb major is the same keys on a guitar.
  return fifths <= 6 ? SHARPS : FLATS
}

/** The key's name, e.g. "A minor" or "Bb major". */
export function keyName(key: MusicalKey): string {
  return `${keySpelling(key)[key.tonic]} ${key.minor ? 'minor' : 'major'}`
}

/** The key a bar's key signature means: fifths (−7…7) and major/minor. */
export function keyFromSignature(fifths: number, minor: boolean): MusicalKey {
  const major = pcOf(fifths * 7)
  return { tonic: minor ? (major + 9) % 12 : major, minor }
}

// --- Scales ------------------------------------------------------------------------------

export type ScaleId = 'major' | 'minor' | 'majorPentatonic' | 'minorPentatonic' | 'majorBlues' | 'minorBlues'

/** Semitones above the root. */
export const SCALES: Readonly<Record<ScaleId, { label: string; intervals: readonly number[] }>> = {
  major: { label: 'major scale', intervals: [0, 2, 4, 5, 7, 9, 11] },
  minor: { label: 'minor scale', intervals: [0, 2, 3, 5, 7, 8, 10] },
  majorPentatonic: { label: 'major pentatonic', intervals: [0, 2, 4, 7, 9] },
  minorPentatonic: { label: 'minor pentatonic', intervals: [0, 3, 5, 7, 10] },
  majorBlues: { label: 'major blues', intervals: [0, 2, 3, 4, 7, 9] },
  minorBlues: { label: 'minor blues', intervals: [0, 3, 5, 6, 7, 10] },
}

/** The seven notes of the key (natural minor for minor keys), as semitones above the tonic. */
export function keyScale(key: MusicalKey): readonly number[] {
  return SCALES[key.minor ? 'minor' : 'major'].intervals
}

/** What the fretboard overlay shows: the key's scale, its pentatonic or blues scale, the chord's tones. */
export type OverlayKind = 'scale' | 'pentatonic' | 'blues' | 'arpeggio'

export interface Overlay {
  /** Pitch class marked as the root. */
  root: number
  /** Every pitch class that fits, the root included. */
  pitchClasses: number[]
  /** "A minor pentatonic", "Am7 arpeggio". */
  label: string
}

/** The notes of the key that fit a solo over it. */
export function keyOverlay(key: MusicalKey, kind: Exclude<OverlayKind, 'arpeggio'>): Overlay {
  const scale: ScaleId =
    kind === 'scale'
      ? key.minor
        ? 'minor'
        : 'major'
      : kind === 'pentatonic'
        ? key.minor
          ? 'minorPentatonic'
          : 'majorPentatonic'
        : key.minor
          ? 'minorBlues'
          : 'majorBlues'
  const tonic = keySpelling(key)[key.tonic]
  const label = kind === 'scale' ? keyName(key) : `${tonic} ${SCALES[scale].label}`
  return {
    root: key.tonic,
    pitchClasses: SCALES[scale].intervals.map((step) => (key.tonic + step) % 12),
    label: kind === 'scale' ? `${label} scale` : label,
  }
}

/** The chord's own notes (its arpeggio); a slash chord's bass note counts too. */
export function chordOverlay(chord: ParsedChord): Overlay {
  const tones = new Set(chord.intervals.map((interval) => (chord.root + interval) % 12))
  tones.add(chord.bass)
  return { root: chord.root, pitchClasses: [...tones], label: `${chord.name} arpeggio` }
}

/** A dot of the overlay on the neck: data string (0 = lowest) and fret from the nut. */
export interface OverlayDot {
  string: number
  neckFret: number
  pitch: number
  root: boolean
}

/**
 * Where the overlay's notes are on a neck tuned `tuning` (open strings, lowest first): every
 * fret from the capo up to `frets` (frets below the capo can't be played).
 */
export function overlayDots(
  overlay: Overlay,
  tuning: readonly number[],
  capo: number,
  frets = 24,
): OverlayDot[] {
  const fits = new Set(overlay.pitchClasses)
  const dots: OverlayDot[] = []
  tuning.forEach((open, string) => {
    for (let neckFret = Math.max(0, capo); neckFret <= frets; neckFret += 1) {
      const pitch = open + neckFret
      if (fits.has(pcOf(pitch))) dots.push({ string, neckFret, pitch, root: pcOf(pitch) === overlay.root })
    }
  })
  return dots
}

// --- Harmony -----------------------------------------------------------------------------

export type HarmonyInterval = 'third' | 'sixth' | 'octave'

const HARMONY_STEPS: Record<HarmonyInterval, number> = { third: 2, sixth: 5, octave: 7 }

/**
 * `pitch` moved `steps` notes along the key's scale (2 = a third up, −5 = a sixth down), so
 * thirds are major or minor as the key has them. A note outside the key moves like the scale
 * note below it and keeps its distance to it (a blue note stays a blue note).
 */
export function diatonicStep(pitch: number, steps: number, key: MusicalKey): number {
  const scale = keyScale(key)
  const above = pcOf(pitch - key.tonic)
  let degree = scale.length - 1
  while (scale[degree] > above) degree -= 1
  const chromatic = above - scale[degree]
  const target = degree + steps
  const octaves = Math.floor(target / scale.length)
  const step = scale[target - octaves * scale.length]
  return pitch - chromatic - scale[degree] + step + 12 * octaves + chromatic
}

/** The second voice for a melody note: a third, sixth or octave above (1) or below (−1) in the key. */
export function harmonyPitch(
  pitch: number,
  interval: HarmonyInterval,
  direction: 1 | -1,
  key: MusicalKey,
): number {
  if (interval === 'octave') return pitch + 12 * direction
  return diatonicStep(pitch, HARMONY_STEPS[interval] * direction, key)
}

// --- What comes next ---------------------------------------------------------------------

export interface SuggestedChord {
  name: string
  /** Roman numeral of the chord in the key, e.g. "vi" or "♭VII". */
  degree: string
}

/** [semitones above the tonic, suffix, numeral] */
type Degree = readonly [number, string, string]

const MAJOR_DEGREES: Record<string, Degree> = {
  I: [0, '', 'I'],
  ii: [2, 'm', 'ii'],
  iii: [4, 'm', 'iii'],
  IV: [5, '', 'IV'],
  V: [7, '', 'V'],
  V7: [7, '7', 'V7'],
  vi: [9, 'm', 'vi'],
  'vii°': [11, 'dim', 'vii°'],
  '♭VII': [10, '', '♭VII'],
  iv: [5, 'm', 'iv'],
}
const MINOR_DEGREES: Record<string, Degree> = {
  i: [0, 'm', 'i'],
  'ii°': [2, 'dim', 'ii°'],
  III: [3, '', 'III'],
  iv: [5, 'm', 'iv'],
  v: [7, 'm', 'v'],
  V: [7, '', 'V'],
  V7: [7, '7', 'V7'],
  VI: [8, '', 'VI'],
  VII: [10, '', 'VII'],
}

/** Common moves from each chord of a key, the most common first (pop, rock, folk). */
const MAJOR_NEXT: Record<string, string[]> = {
  start: ['I', 'vi', 'IV', 'V'],
  I: ['IV', 'V', 'vi', 'ii', 'iii'],
  ii: ['V', 'V7', 'IV', 'I'],
  iii: ['vi', 'IV', 'ii'],
  IV: ['V', 'I', 'ii', 'vi', 'iv'],
  iv: ['I'],
  V: ['I', 'vi', 'IV'],
  V7: ['I', 'vi'],
  vi: ['IV', 'ii', 'V', 'iii'],
  'vii°': ['I', 'iii'],
  '♭VII': ['I', 'IV'],
}
const MINOR_NEXT: Record<string, string[]> = {
  start: ['i', 'VI', 'iv', 'VII'],
  i: ['iv', 'VI', 'VII', 'v', 'III'],
  'ii°': ['V', 'v', 'V7'],
  III: ['VI', 'iv', 'VII'],
  iv: ['V', 'i', 'VII', 'v'],
  v: ['i', 'VI'],
  V: ['i', 'VI'],
  V7: ['i', 'VI'],
  VI: ['VII', 'III', 'iv', 'ii°'],
  VII: ['III', 'i', 'VI'],
}

type Flavour = 'major' | 'minor' | 'dim' | 'dom7' | 'other'

function flavourOf(chord: ParsedChord): Flavour {
  if (chord.quality === 'dominant7') return 'dom7'
  if (chord.quality === 'minor' || chord.quality === 'minor7') return 'minor'
  if (chord.quality === 'diminished' || chord.quality === 'halfDiminished') return 'dim'
  if (chord.quality === 'major' || chord.quality === 'major7' || chord.quality === 'power') return 'major'
  return 'other'
}

function flavourOfSuffix(suffix: string): Flavour {
  if (suffix === '7') return 'dom7'
  if (suffix === 'm') return 'minor'
  if (suffix === 'dim') return 'dim'
  return 'major'
}

/** The numeral of `chord` in the key: same root, the closest quality. */
function degreeOf(chord: ParsedChord, degrees: Record<string, Degree>, key: MusicalKey): string | null {
  const step = pcOf(chord.root - key.tonic)
  const flavour = flavourOf(chord)
  const sameRoot = Object.entries(degrees).filter(([, [semitones]]) => semitones === step)
  const exact = sameRoot.find(([, [, suffix]]) => flavourOfSuffix(suffix) === flavour)
  // A dominant seventh on a major degree is that degree (G7 in C is V7, not "other").
  const close = sameRoot.find(([, [, suffix]]) => flavour === 'dom7' && flavourOfSuffix(suffix) === 'major')
  return (exact ?? close ?? (flavour === 'other' ? sameRoot[0] : undefined))?.[0] ?? null
}

/**
 * Chords that commonly follow `previous` in `key` (null: chords to start with). A dominant
 * seventh from outside the key (E7 in C) resolves a fifth down first (Am).
 */
export function nextChordSuggestions(
  previous: ParsedChord | null,
  key: MusicalKey,
  limit = 5,
): SuggestedChord[] {
  const degrees = key.minor ? MINOR_DEGREES : MAJOR_DEGREES
  const moves = key.minor ? MINOR_NEXT : MAJOR_NEXT
  const names = keySpelling(key)
  const chordOf = ([semitones, suffix, degree]: Degree): SuggestedChord => ({
    name: `${names[(key.tonic + semitones) % 12]}${suffix}`,
    degree,
  })
  const found: SuggestedChord[] = []
  const degree = previous == null ? 'start' : degreeOf(previous, degrees, key)
  if (previous != null && degree == null && flavourOf(previous) === 'dom7') {
    // A secondary dominant: its chord of resolution, major or minor as the key has it.
    const target = pcOf(previous.root + 5)
    const inKey = Object.values(degrees).find(
      ([semitones, suffix]) => pcOf(key.tonic + semitones) === target && suffix !== '7',
    )
    found.push(
      inKey != null ? chordOf(inKey) : { name: `${names[target]}${key.minor ? 'm' : ''}`, degree: '' },
    )
  }
  for (const next of moves[degree ?? 'start'] ?? moves.start) found.push(chordOf(degrees[next]))
  const seen = new Set<string>()
  return found
    .filter((chord) => chord.name !== previous?.name && !seen.has(chord.name) && seen.add(chord.name) != null)
    .slice(0, limit)
}
