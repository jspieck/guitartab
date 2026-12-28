import { mapFromTaps, tapsInBar } from '../../utils/audioTimeMap'
import type { HeardNote } from './noteExtraction'

/**
 * Where the bars of a recording are: a steady tempo guessed from the note starts, or the
 * player's taps. Pure. Positions are counted in quarter notes from the first bar line.
 */

export interface Meter {
  numerator: number
  denominator: number
}

/** A steady beat: the tempo and one beat's time. */
export interface SteadyBeat {
  /** quarter notes per minute */
  bpm: number
  /** seconds; where bar 1 starts (a note's start) */
  firstBar: number
}

/** The bar lines in seconds, first to last (one more than there are bars). */
export type BarLines = number[]

export const TEMPO_RANGE = { min: 40, max: 240 } as const

const GUESS_FROM = 50
const GUESS_TO = 190
/** The first look at the tempo uses this much of the recording (seconds): finer isn't needed yet. */
const FIRST_LOOK = 60
/** Tapping and sounds that speak late shift the beat by at most this (seconds). */
const MAX_SHIFT = 0.07

export function quartersPerBar({ numerator, denominator }: Meter): number {
  return (numerator * 4) / denominator
}

/** How well the notes agree on a pulse of `frequency` per second, 0…1. */
function pulse(notes: readonly HeardNote[], frequency: number): number {
  let x = 0
  let y = 0
  let total = 0
  for (const { start, level } of notes) {
    const angle = 2 * Math.PI * frequency * start
    x += level * Math.cos(angle)
    y += level * Math.sin(angle)
    total += level
  }
  return total > 0 ? Math.hypot(x, y) / total : 0
}

/** Notes on the quarters count most, then eighths, triplets and 16ths; medium tempos are likelier. */
function tempoScore(notes: readonly HeardNote[], bpm: number): number {
  const quarters = bpm / 60
  const fit =
    pulse(notes, quarters) +
    0.7 * pulse(notes, 2 * quarters) +
    0.5 * pulse(notes, 3 * quarters) +
    0.4 * pulse(notes, 4 * quarters)
  return fit * Math.exp(-0.5 * (Math.log2(bpm / 105) / 0.9) ** 2)
}

function bestTempo(notes: readonly HeardNote[], from: number, to: number, step: number): number {
  let best = from
  let bestScore = -1
  for (let bpm = from; bpm <= to + 1e-9; bpm += step) {
    const score = tempoScore(notes, bpm)
    if (score > bestScore) {
      bestScore = score
      best = bpm
    }
  }
  return best
}

/** The tempo around `near` (what the player typed) that fits the notes best, or anywhere. */
export function guessTempo(notes: readonly HeardNote[], near?: number): number | null {
  if (notes.length < 2) return null
  const from = notes[0].start
  const opening = notes.filter((note) => note.start - from <= FIRST_LOOK)
  const rough =
    near != null
      ? bestTempo(opening, near * 0.97, near * 1.03, 0.05)
      : bestTempo(opening, GUESS_FROM, GUESS_TO, 0.1)
  return bestTempo(notes, rough * 0.995, rough * 1.005, 0.01)
}

/** Adds bars at both ends until every note is inside (a pickup gets a bar of its own). */
function coverNotes(lines: BarLines, notes: readonly HeardNote[], quarter: number): BarLines {
  const covered = [...lines]
  // A note a hair before the first line belongs on it.
  const slack = quarter / 8
  const first = notes[0]?.start ?? covered[0]
  const last = notes[notes.length - 1]?.start ?? covered[covered.length - 1]
  const opening = covered[1] - covered[0]
  while (first < covered[0] - slack) covered.unshift(covered[0] - opening)
  const closing = covered[covered.length - 1] - covered[covered.length - 2]
  while (last >= covered[covered.length - 1] - slack) covered.push(covered[covered.length - 1] + closing)
  return covered
}

/** Bar lines at a steady tempo, bar 1 starting at the note played at `beat.firstBar`. */
export function steadyBarLines(beat: SteadyBeat, meter: Meter, notes: readonly HeardNote[]): BarLines {
  const quarter = 60 / beat.bpm
  const bar = quartersPerBar(meter) * quarter
  const lines = coverNotes([beat.firstBar, beat.firstBar + bar], notes, quarter)
  // One note is a little early or late: all of them together say where the beat is.
  return coverNotes(shiftToNotes(lines, meter, notes), notes, quarter)
}

/** Taps needed for a beat map: a whole bar and the next one's first beat. */
export function tapsNeeded(meter: Meter): number {
  return tapsInBar(meter.numerator, meter.denominator) + 1
}

/** Bar lines from taps, the first tap being beat 1 of bar 1; null for too few. */
export function tappedBarLines(
  taps: readonly number[],
  meter: Meter,
  notes: readonly HeardNote[],
): BarLines | null {
  if (taps.length < tapsNeeded(meter)) return null
  const perBar = tapsInBar(meter.numerator, meter.denominator)
  const map = mapFromTaps(taps, new Array(Math.ceil(taps.length / perBar)).fill(perBar))
  if (map == null || map.anchors.length < 2) return null
  const lines = map.anchors.map(([, seconds]) => seconds)
  const quarter = (lines[1] - lines[0]) / quartersPerBar(meter)
  // Before covering: a shifted grid can need a bar less.
  return coverNotes(shiftToNotes(lines, meter, notes), notes, quarter)
}

/** Where a time lies, in quarters from the first bar line. */
export function quartersAt(lines: BarLines, meter: Meter, seconds: number): number {
  let bar = 0
  while (bar < lines.length - 2 && seconds >= lines[bar + 1]) bar += 1
  return (bar + (seconds - lines[bar]) / (lines[bar + 1] - lines[bar])) * quartersPerBar(meter)
}

/**
 * People tap a little early and instruments speak a little late: moves all lines together
 * (by at most `MAX_SHIFT`, and less than half a 16th) to where the notes fall on the beats.
 */
function shiftToNotes(lines: BarLines, meter: Meter, notes: readonly HeardNote[]): BarLines {
  const quarter = (lines[lines.length - 1] - lines[0]) / ((lines.length - 1) * quartersPerBar(meter))
  const inside = notes.filter((note) => note.start >= lines[0] && note.start < lines[lines.length - 1])
  if (inside.length === 0) return lines
  const reach = Math.min(MAX_SHIFT, quarter / 8)
  let best = 0
  let bestFit = -Infinity
  for (let step = -20; step <= 20; step += 1) {
    const shift = (step / 20) * reach
    let fit = 0
    for (const { start, level } of inside) {
      const turn = 2 * Math.PI * quartersAt(lines, meter, start - shift)
      fit += level * (Math.cos(turn) + Math.cos(2 * turn) + 0.5 * Math.cos(4 * turn))
    }
    if (fit > bestFit) {
      bestFit = fit
      best = shift
    }
  }
  return lines.map((line) => line + best)
}

/** The tempo to write in the song: the middle one of the bars' tempos. */
export function writtenTempo(lines: BarLines, meter: Meter): number {
  const tempos = lines
    .slice(1)
    .map((line, i) => (60 * quartersPerBar(meter)) / (line - lines[i]))
    .sort((a, b) => a - b)
  return Math.round(tempos[tempos.length >> 1] ?? 120)
}
