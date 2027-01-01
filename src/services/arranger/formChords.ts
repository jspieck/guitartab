import { keyAt } from '../harmonyContext'
import { keySpelling } from '../../utils/musicTheory'

const STEPS: Record<string, number> = { I: 0, IV: 5, V: 7 }

/** Chord names for a form's numerals (I7, IV7, V7) in the key of bar `bar`. */
export function dominantChords(degrees: readonly string[], bar: number): string[] {
  const key = keyAt(bar)
  const names = keySpelling(key)
  return degrees.map((degree) => `${names[(key.tonic + STEPS[degree.replace('7', '')]) % 12]}7`)
}
