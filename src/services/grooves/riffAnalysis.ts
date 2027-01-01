import type { Beat, Note } from '../../types/song'
import type { MeterName } from '../../data/grooves/format'
import { parseMeter } from '../../data/grooves/format'
import Duration from '../../utils/duration'
import { GRID_STEPS, stepFitsBar } from '../../utils/drumGrid'

/**
 * What a drummer hears in a guitar part (Big win 52): where its notes start and how much each one
 * weighs. Pure, no AI: an accent weighs more than a plain note, an open note more than the palm
 * mutes around it, a chord more than a single note, a long note more than a short one, the first
 * note after a rest more than one in a run; dead and ghost notes weigh little.
 */

export interface RiffBar {
  meter: MeterName
  /** The bar cut into steps: sixteenths, or triplets when the riff plays those. */
  stepTicks: number
  /** Weight of the riff's note at each step; 0: none starts there. */
  weights: number[]
}

export interface Riff {
  bars: RiffBar[]
  /** Steps whose note stands out of the riff, per bar. */
  accents: boolean[][]
}

interface Onset {
  ticks: number
  weight: number
}

const hasNotes = (beat: Beat) => (beat.notes ?? []).some((note) => note != null && !note.tied)

/** Every struck beat of a voice with what it weighs by itself. `muted`: the riff palm-mutes some notes. */
function voiceOnsets(beats: readonly Beat[], muted: boolean): Onset[] {
  const onsets: Onset[] = []
  let ticks = 0
  let rested = false
  for (const beat of beats) {
    const length = Duration.getDurationOfNote(beat, false)
    const notes = (beat.notes ?? []).filter((note): note is Note => note != null && !note.tied)
    if (notes.length > 0) {
      onsets.push({ ticks, weight: weightOf(notes, length, muted) + (rested ? 0.3 : 0) })
      rested = false
    } else if (beat.duration.endsWith('r') && length >= 4) {
      rested = true
    }
    ticks += length
  }
  return onsets
}

function weightOf(notes: readonly Note[], ticks: number, muted: boolean): number {
  const some = (test: (note: Note) => unknown) => notes.some((note) => test(note))
  let weight = 1
  if (some((note) => note.heavyAccentuated)) weight += 1.3
  else if (some((note) => note.accentuated)) weight += 1
  // among palm mutes an open note is the accent
  if (muted) weight += notes.every((note) => note.palmMute) ? -0.3 : 0.6
  if (notes.length >= 3) weight += 0.2
  if (ticks >= 16) weight += 0.3
  if (notes.every((note) => note.dead || note.ghost)) weight -= 0.8
  return Math.max(0.1, weight)
}

/** The step the riff's notes start on: sixteenths, else triplets; of two that miss, the one that misses less. */
function riffStep(onsets: readonly Onset[], barTicks: number): number {
  if (barTicks % GRID_STEPS.s !== 0) return GRID_STEPS.t
  const missed = (step: number) =>
    onsets.filter(({ ticks }) => Math.abs(ticks / step - Math.round(ticks / step)) > 1e-3).length
  let best: number = GRID_STEPS.s
  for (const step of [GRID_STEPS.e3, GRID_STEPS.s3]) {
    if (stepFitsBar(step, barTicks) && missed(step) < missed(best)) best = step
  }
  return best
}

/** Reads a part: its bars as voices of beats, with their time signatures. */
export function analyseRiff(
  bars: readonly { voices: readonly (readonly Beat[])[]; meter: MeterName }[],
): Riff {
  const muted = bars.some(({ voices }) =>
    voices.some((beats) => beats.some((beat) => hasNotes(beat) && beat.notes.some((note) => note?.palmMute))),
  )
  const read = bars.map(({ voices, meter }): RiffBar => {
    const { numerator, denominator } = parseMeter(meter)
    const barTicks = (numerator * 64) / denominator
    const onsets = voices.flatMap((beats) => voiceOnsets(beats, muted))
    const stepTicks = riffStep(onsets, barTicks)
    const weights = new Array<number>(Math.round(barTicks / stepTicks)).fill(0)
    for (const { ticks, weight } of onsets) {
      const step = Math.round(ticks / stepTicks)
      if (step < weights.length) weights[step] = Math.max(weights[step], weight)
    }
    return { meter, stepTicks, weights }
  })
  return { bars: read, accents: accentsOf(read) }
}

/**
 * The notes that stand out: the heavier half when the riff has light and heavy notes; in an even
 * riff every note, as long as it leaves room, else the ones on the eighths.
 */
function accentsOf(bars: readonly RiffBar[]): boolean[][] {
  const weights = bars.flatMap((bar) => bar.weights.filter((weight) => weight > 0))
  const [lightest, heaviest] = [Math.min(...weights), Math.max(...weights)]
  const steps = bars.reduce((sum, bar) => sum + bar.weights.length, 0)
  const even = heaviest - lightest < 0.5
  const crowded = weights.length > steps * 0.6
  const limit = (lightest + heaviest) / 2
  return bars.map(({ weights: bar, stepTicks }) =>
    bar.map((weight, step) => {
      if (weight === 0) return false
      if (!even) return weight >= limit
      const onEighth = Math.abs((step * stepTicks) / 8 - Math.round((step * stepTicks) / 8)) < 1e-6
      return !crowded || onEighth
    }),
  )
}
