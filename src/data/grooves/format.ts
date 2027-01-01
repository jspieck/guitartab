import type { HitStrength } from '../../utils/drumGrid'

/**
 * The groove format (Big win 52): drum patterns as text, shared by the groove library, the Jam's
 * styles and (later) the band. Data and pure functions only: nothing here or in `bars.ts` and
 * `plan.ts` knows the editor, the stores or the interface.
 *
 * A bar is a set of rows, one per drum, one character per step:
 *
 *     kick:  'x... ..x. x... ....'
 *     snare: '.... X... .g.. X...'
 *
 * - `x` a hit, `X` an accent, `g` a ghost note, `.` nothing. Spaces are only for reading.
 * - **The length of the rows is the step:** a bar is cut into as many equal steps as its rows have
 *   characters. In 4/4, 16 characters are sixteenths, 12 are triplet eighths (shuffle, swing), 32
 *   are thirty-seconds; in 3/4, 12 are sixteenths and 9 triplets; in 12/8, 12 are eighths.
 * - All rows of a bar have the same length. A row that is just `'.'` is silent: that is how a fill
 *   or a variation takes out a drum of the main bar.
 * - A drum is a name from `KIT` or a General MIDI drum number as text (`'60'`).
 */
export type DrumRows = Partial<Record<DrumName | `${number}`, string>>

/** General MIDI notes of the drums patterns can name. */
export const KIT = {
  kick: 36,
  stick: 37,
  snare: 38,
  clap: 39,
  floor: 43,
  tomLow: 45,
  tomMid: 47,
  tomHigh: 48,
  hat: 42,
  pedal: 44,
  openHat: 46,
  crash: 49,
  ride: 51,
  china: 52,
  bell: 53,
  tambourine: 54,
  splash: 55,
  cowbell: 56,
  shaker: 70,
} as const

export type DrumName = keyof typeof KIT

/** A time signature as written: `4/4`, `12/8`. */
export type MeterName = `${number}/${number}`

/** A groove in one time signature. */
export interface GroovePattern {
  /** The bar that repeats. */
  main: DrumRows
  /** Rows that replace the main bar's in every second bar: a drummer varies the kick, not the beat. */
  variation?: DrumRows
  /** Rows that replace the main bar's at the end of a phrase: a short fill, then a big one. */
  fills?: readonly [DrumRows, DrumRows]
  /** A whole bar that leads in (count-in hats, pick-up). */
  intro?: DrumRows
  /** A whole bar to stop on. */
  ending?: DrumRows
  /** Whole bars that follow one another instead of main and variation (a saved groove of several bars). */
  phrase?: readonly DrumRows[]
}

export type GrooveFeel = 'straight' | 'shuffle' | 'half-time' | 'double-time'
/** 1 quiet, 2 medium, 3 loud and busy. */
export type GrooveEnergy = 1 | 2 | 3

export const GENRES = [
  'Rock',
  'Punk',
  'Metal',
  'Metalcore',
  'Blues',
  'Funk',
  'Pop',
  'Disco',
  'Country',
  'Reggae',
  'Latin',
  'Jazz',
  'Folk',
  'Surf',
  'Post-rock',
  'Hip-hop',
] as const

export type Genre = (typeof GENRES)[number]

export interface Groove {
  id: string
  name: string
  genre: Genre | 'Mine'
  feel: GrooveFeel
  energy: GrooveEnergy
  /** A tempo it sounds right at (quarters per minute); only a hint, songs keep theirs. */
  tempo: number
  /** One line: what makes it this groove. */
  about: string
  patterns: Readonly<Partial<Record<MeterName, GroovePattern>>>
}

/** A library groove: every part written out. */
export type LibraryGroove = Groove & {
  genre: Genre
  patterns: Readonly<Partial<Record<MeterName, Required<Omit<GroovePattern, 'phrase'>>>>>
}

export const STRENGTHS: Readonly<Record<string, HitStrength | undefined>> = {
  x: 'normal',
  X: 'accent',
  g: 'ghost',
}

/** A pattern row without the spaces. */
export function steps(pattern: string): string {
  return pattern.replace(/\s/g, '')
}

/** The General MIDI note of a row's drum. */
export function drumNote(drum: string): number {
  return (KIT as Record<string, number>)[drum] ?? Number(drum)
}

export function meterName(meta: { numerator: number; denominator: number }): MeterName {
  return `${meta.numerator}/${meta.denominator}`
}

export function parseMeter(name: string): { numerator: number; denominator: number } {
  const [numerator, denominator] = name.split('/').map(Number)
  return { numerator, denominator }
}

/** The time signatures a groove is written in, its default first. */
export function grooveMeters(groove: Groove): MeterName[] {
  return Object.keys(groove.patterns) as MeterName[]
}
