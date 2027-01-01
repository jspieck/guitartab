import type { Genre, GrooveEnergy, GrooveFeel, LibraryGroove, MeterName } from './format'
import { DANCE_GROOVES } from './library/dance'
import { HEAVY_GROOVES } from './library/heavy'
import { ROCK_GROOVES } from './library/rock'
import { ROOTS_GROOVES } from './library/roots'

/**
 * The groove library (Big win 52). Format: `format.ts`; a groove as bars: `bars.ts`; a groove laid
 * over the bars of a song: `plan.ts`.
 */
export const GROOVES: readonly LibraryGroove[] = [
  ...ROCK_GROOVES,
  ...HEAVY_GROOVES,
  ...ROOTS_GROOVES,
  ...DANCE_GROOVES,
]

/** A library groove by id. Throws on an unknown one. */
export function libraryGroove(id: string): LibraryGroove {
  const groove = GROOVES.find((candidate) => candidate.id === id)
  if (groove == null) throw new Error(`Unknown groove ${id}`)
  return groove
}

/** What the browser filters by; null or '' means any. */
export interface GrooveFilter {
  genre: Genre | ''
  feel: GrooveFeel | ''
  meter: MeterName | ''
  energy: GrooveEnergy | 0
}

export function filterGrooves<
  T extends Pick<LibraryGroove, 'feel' | 'energy' | 'patterns'> & { genre: string },
>(grooves: readonly T[], { genre, feel, meter, energy }: GrooveFilter): T[] {
  return grooves.filter(
    (groove) =>
      (genre === '' || groove.genre === genre) &&
      (feel === '' || groove.feel === feel) &&
      (meter === '' || groove.patterns[meter] != null) &&
      (energy === 0 || groove.energy === energy),
  )
}
