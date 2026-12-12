/** Room for recent frets in the touch pad's row (one grid row of 8, minus its label). */
export const RECENT_FRET_COUNT = 7

/**
 * The recent frets after `fret` was entered: newest first, each fret once. A riff mostly
 * repeats a few frets, so on a phone they sit in one row instead of across two grid pages.
 */
export function withRecentFret(recent: readonly number[], fret: number, max = RECENT_FRET_COUNT): number[] {
  return [fret, ...recent.filter((other) => other !== fret)].slice(0, max)
}
