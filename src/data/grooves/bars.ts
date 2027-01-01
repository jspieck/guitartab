import type { HitStrength, StepHits } from '../../utils/drumGrid'
import {
  type DrumName,
  drumNote,
  KIT,
  type DrumRows,
  type GroovePattern,
  type MeterName,
  parseMeter,
  STRENGTHS,
  steps,
} from './format'

/**
 * From pattern rows to a bar of drum hits, and what can be done to such a bar: a crash, a made-up
 * fill. Pure; see `format.ts` for the rows and `plan.ts` for whole songs.
 */

export type { StepHits } from '../../utils/drumGrid'

/** A bar cut into equal steps. */
export type DrumBar = StepHits[]

const KICK = 36
const SNARE = 38
/** What a crash takes the place of. */
const TIMEKEEPERS = [42, 46, 51, 53]

/** Rows as a bar. Throws on rows of different lengths or unknown signs (a mistake in a pattern). */
export function drumBar(rows: DrumRows): DrumBar {
  const written = Object.entries(rows).map(([drum, row]) => ({ drum, row: steps(row ?? '') }))
  const length = Math.max(1, ...written.map(({ row }) => row.length))
  const bar: DrumBar = Array.from({ length }, () => new Map())
  for (const { drum, row } of written) {
    if (row === '.' || row === '') continue
    if (row.length !== length) throw new Error(`${drum}: ${row.length} steps, the bar has ${length}`)
    const midi = drumNote(drum)
    if (!Number.isInteger(midi)) throw new Error(`Not a drum: ${drum}`)
    for (let step = 0; step < length; step += 1) {
      const strength = STRENGTHS[row[step]]
      if (strength != null) bar[step].set(midi, strength)
      else if (row[step] !== '.') throw new Error(`Not a drum hit: ${row[step]}`)
    }
  }
  return bar
}

const SIGNS: Record<HitStrength, string> = { normal: 'x', accent: 'X', ghost: 'g' }
const KIT_NAMES = new Map<number, DrumName>(
  Object.entries(KIT).map(([name, note]) => [note, name as DrumName]),
)

/** A bar as rows (`drumBar` the other way round), to keep a groove as text. */
export function drumRows(bar: DrumBar): DrumRows {
  const drums = [...new Set(bar.flatMap((hits) => [...hits.keys()]))].sort((a, b) => a - b)
  const row = (drum: number) => bar.map((hits) => (hits.has(drum) ? SIGNS[hits.get(drum)!] : '.')).join('')
  // an empty bar still has its length
  if (drums.length === 0) return { kick: '.'.repeat(bar.length) }
  return Object.fromEntries(drums.map((drum) => [KIT_NAMES.get(drum) ?? String(drum), row(drum)]))
}

/** Steps in one beat of the meter (a dotted quarter in 6/8, 9/8 and 12/8). */
export function beatSteps(meter: MeterName, stepCount: number): number {
  const { numerator, denominator } = parseMeter(meter)
  const compound = denominator >= 8 && numerator > 3 && numerator % 3 === 0
  const beats = compound ? numerator / 3 : (numerator * 4) / denominator
  return stepCount / beats
}

/** A crash with the kick instead of the hi-hat or ride on the first step. */
export function addCrash(bar: DrumBar): void {
  for (const drum of TIMEKEEPERS) bar[0].delete(drum)
  bar[0].set(49, 'accent')
  if (!bar[0].has(KICK)) bar[0].set(KICK, 'normal')
}

/**
 * A fill for patterns without one: the snare down the toms at the end of the bar, the kick on the
 * last hit. Big: two beats, at most half the bar; small: one beat, at most four steps.
 */
export function addFill(
  bar: DrumBar,
  size: 'small' | 'big',
  stepsPerBeat: number,
  sixteenths: boolean,
): void {
  const length = Math.floor(
    size === 'big' ? Math.min(2 * stepsPerBeat, bar.length / 2) : Math.min(stepsPerBeat, 4),
  )
  const drums = size === 'big' ? [SNARE, 48, 47, 45] : [SNARE, 48, 45]
  // Eighths for long fills in 16th meters, so a big fill doesn't become a drum roll.
  const spacing = sixteenths && length >= 8 ? 2 : 1
  const drumAt = (j: number) => drums[Math.floor((j * drums.length) / length)]
  for (let j = 0; j < length; j += 1) {
    const hits: StepHits = new Map()
    if (j % spacing === 0) {
      // the first hit on each drum is the strong one
      hits.set(drumAt(j), j === 0 || drumAt(j - 1) !== drumAt(j) ? 'accent' : 'normal')
      if (j === length - spacing) hits.set(KICK, 'normal')
    }
    bar[bar.length - length + j] = hits
  }
}

/** One hit of crash and kick, left to ring: an ending for patterns without one. */
export function endingBar(stepCount: number): DrumBar {
  const bar: DrumBar = Array.from({ length: stepCount }, () => new Map())
  bar[0].set(49, 'accent').set(KICK, 'normal')
  return bar
}

/** The groove's bar at a place in the phrase (0 = its first bar): main, variation, main… */
export function patternBar(pattern: GroovePattern, index: number): DrumBar {
  if (pattern.phrase?.length) return drumBar(pattern.phrase[index % pattern.phrase.length])
  return drumBar({ ...pattern.main, ...(index % 2 === 1 ? pattern.variation : {}) })
}

/** The groove's short or big fill (the library's own, else one made from the main bar). */
export function fillBar(pattern: GroovePattern, size: 'small' | 'big', meter: MeterName, index = 0): DrumBar {
  if (pattern.fills) return drumBar({ ...pattern.main, ...pattern.fills[size === 'small' ? 0 : 1] })
  const bar = patternBar(pattern, index)
  const { numerator, denominator } = parseMeter(meter)
  addFill(bar, size, beatSteps(meter, bar.length), bar.length === (numerator * 16) / denominator)
  return bar
}
