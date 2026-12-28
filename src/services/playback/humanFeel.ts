/**
 * The small differences between a player and a machine: nobody plays every note at the same
 * moment and with the same force. Pure numbers for `notePlayback`; switched off with
 * `Settings.humanFeel` (Practice options).
 *
 * The variation is a hash of the place in the song, not `Math.random`: a pass through a loop
 * differs from the one before, but an exported file sounds the same every time.
 */

/** 0…1 from whole numbers, evenly spread. */
export function vary(...seed: number[]): number {
  let hash = 0x811c9dc5
  for (const value of seed) {
    hash = Math.imul(hash ^ (value + 0x9e37), 0x01000193)
    hash ^= hash >>> 15
  }
  hash = Math.imul(hash ^ (hash >>> 13), 0x5bd1e995)
  return ((hash ^ (hash >>> 15)) >>> 0) / 0x100000000
}

/** Latest a beat comes in, in seconds; drummers are tighter. Only late: early could be in the past. */
const LATE = 0.008
const LATE_DRUMS = 0.004

export function lateness(drums: boolean, ...seed: number[]): number {
  return vary(...seed) * (drums ? LATE_DRUMS : LATE)
}

/** Seconds between neighbouring strings of a chord that isn't written as a strum. */
const CHORD_SPREAD = 0.003

/** When the `order`th note of a chord sounds: the pick crosses the strings, a keyboard's keys land unevenly. */
export function chordSpread(order: number, notes: number, fretted: boolean, ...seed: number[]): number {
  if (notes < 2) return 0
  return fretted ? order * CHORD_SPREAD : vary(...seed) * CHORD_SPREAD * 2
}

const EPSILON = 1e-6
const onGrid = (ticks: number, grid: number) => {
  const rest = ticks % grid
  return rest < EPSILON || grid - rest < EPSILON
}

/**
 * Loudness by the place in the bar: beat 1 leads, the other beats follow, what lies between
 * them is lighter. Drums show it most (a hi-hat of equal hits is what sounds programmed).
 * `ticks` from the bar start (whole = 64).
 */
export function metricWeight(ticks: number, numerator: number, denominator: number, drums: boolean): number {
  const compound = denominator >= 8 && numerator % 3 === 0
  const beat = (64 / denominator) * (compound ? 3 : 1)
  if (ticks < EPSILON) return drums ? 1.05 : 1.03
  if (onGrid(ticks, beat)) return 1
  const between = compound ? onGrid(ticks, beat / 3) : onGrid(ticks, beat / 2)
  if (drums) return between ? 0.84 : 0.72
  return between ? 0.95 : 0.9
}

/** A strum is strongest on the strings the pick meets first; an upstroke is lighter altogether. */
export function strumWeight(order: number, notes: number, up: boolean): number {
  const along = notes > 1 ? order / (notes - 1) : 0
  return (up ? 0.88 : 1.02) * (1 - along * (up ? 0.3 : 0.14))
}
