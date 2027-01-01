import type { Beat, Note } from '../types/song'
import type { NoteLengthCode } from '../types/tab'
import Duration from './duration'

/**
 * The drum step grid: one bar of a drum track as cells (rows = the track's drums, columns =
 * steps of an eighth, sixteenth or thirty-second, straight or as triplets). A cell holds how hard
 * the drum is hit. Reading puts each hit in the step it starts on; writing turns the cells back
 * into beats: a beat at every step with a hit, lasting to the next one, rests before the first.
 * The step grid dialog and the groove library (Big win 52) both write bars this way.
 */

/** Grid step lengths in ticks (whole = 64); `e3` and `s3` are triplets. */
export const GRID_STEPS = { e: 8, e3: 16 / 3, s: 4, s3: 8 / 3, t: 2 } as const
export type GridStep = keyof typeof GRID_STEPS

/** How hard a drum is hit: a ghost note, a plain one, an accent. */
export type HitStrength = 'ghost' | 'normal' | 'accent'

/** The hits of one step: MIDI drum note → strength. */
export type StepHits = Map<number, HitStrength>

const TOLERANCE = 1e-6

export interface DrumGrid {
  /** Number of steps (columns). */
  steps: number
  /** Hit drums per step. */
  hits: StepHits[]
  /** Some hits did not start on a step (triplets, shorter notes): writing moves them onto the grid. */
  offGrid: boolean
}

function ticksOf(beat: Beat): number {
  return Duration.getDurationOfNote(beat, false)
}

export function strengthOf(note: Pick<Note, 'ghost' | 'accentuated' | 'heavyAccentuated'>): HitStrength {
  if (note.ghost) return 'ghost'
  return note.accentuated || note.heavyAccentuated ? 'accent' : 'normal'
}

/** Whether a step length is a triplet: three of them take the time of two plain notes. */
function isTriplet(stepTicks: number): boolean {
  return Math.abs(stepTicks - Math.round(stepTicks)) > TOLERANCE
}

/** Whether a bar can be cut into these steps (triplets need whole groups of three). */
export function stepFitsBar(stepTicks: number, barTicks: number): boolean {
  if (!isTriplet(stepTicks)) return stepTicks <= barTicks
  const groups = barTicks / (3 * stepTicks)
  return Math.abs(groups - Math.round(groups)) < TOLERANCE
}

/** The steps of a bar of `barTicks` (the last one is shorter when they don't divide it, e.g.
 * eighths in 3/16) and the hits of its beats in them. */
export function readDrumGrid(beats: readonly Beat[], barTicks: number, stepTicks: number): DrumGrid {
  const steps = Math.max(1, Math.ceil(barTicks / stepTicks - TOLERANCE))
  const hits: StepHits[] = Array.from({ length: steps }, () => new Map())
  let offGrid = false
  let ticks = 0
  for (const beat of beats) {
    const notes = (beat.notes ?? []).filter((note): note is Note => note != null && !note.tied)
    if (notes.length > 0) {
      const exact = ticks / stepTicks
      const step = Math.round(exact)
      if (Math.abs(step - exact) > 1e-4) offGrid = true
      for (const note of notes) hits[Math.min(steps - 1, step)].set(note.fret, strengthOf(note))
    }
    ticks += ticksOf(beat)
  }
  return { steps, hits, offGrid }
}

/** The widest step every hit of these bars starts on; null when no step fits them all. */
export function fittingStep(bars: readonly { beats: readonly Beat[]; barTicks: number }[]): GridStep | null {
  const fits = (step: GridStep) =>
    bars.every(
      ({ beats, barTicks }) =>
        stepFitsBar(GRID_STEPS[step], barTicks) && !readDrumGrid(beats, barTicks, GRID_STEPS[step]).offGrid,
    )
  return (Object.keys(GRID_STEPS) as GridStep[]).find(fits) ?? null
}

/** Note values (ticks) a gap is written with, longest first: plain and dotted, down to a 32nd. */
const VALUES: { ticks: number; duration: NoteLengthCode; dotted: boolean }[] = [
  { ticks: 64, duration: 'w', dotted: false },
  { ticks: 48, duration: 'h', dotted: true },
  { ticks: 32, duration: 'h', dotted: false },
  { ticks: 24, duration: 'q', dotted: true },
  { ticks: 16, duration: 'q', dotted: false },
  { ticks: 12, duration: 'e', dotted: true },
  { ticks: 8, duration: 'e', dotted: false },
  { ticks: 6, duration: 's', dotted: true },
  { ticks: 4, duration: 's', dotted: false },
  { ticks: 3, duration: 't', dotted: true },
  { ticks: 2, duration: 't', dotted: false },
]

interface Piece {
  duration: NoteLengthCode
  dotted: boolean
  tuplet?: number
}

/** A length in ticks as note values, longest first. */
export function splitIntoNoteValues(ticks: number): { duration: NoteLengthCode; dotted: boolean }[] {
  const parts: { duration: NoteLengthCode; dotted: boolean }[] = []
  let left = ticks
  while (left > TOLERANCE) {
    const value = VALUES.find((candidate) => candidate.ticks <= left + TOLERANCE)
    if (value == null) break
    parts.push({ duration: value.duration, dotted: value.dotted })
    left -= value.ticks
  }
  return parts
}

/** A stretch of the bar: its start, the hits it starts with (none: a rest) and how it is written. */
interface Span {
  at: number
  hits: StepHits | null
  pieces: Piece[]
}

/** Straight steps: every hit lasts to the next one. */
function straightSpans(hits: readonly StepHits[], barTicks: number, stepTicks: number): Span[] {
  const ticksAt = (step: number) => Math.min(step * stepTicks, barTicks)
  const starts = hits.flatMap((drums, step) => (drums.size > 0 ? [step] : []))
  const spans: Span[] = []
  const firstStart = starts[0] ?? hits.length
  if (firstStart > 0) spans.push({ at: 0, hits: null, pieces: splitIntoNoteValues(ticksAt(firstStart)) })
  starts.forEach((step, i) => {
    const length = ticksAt(starts[i + 1] ?? hits.length) - ticksAt(step)
    spans.push({ at: ticksAt(step), hits: hits[step], pieces: splitIntoNoteValues(length) })
  })
  return spans
}

/**
 * Triplet steps: every group of three is complete in itself (so the tuplets always add up); a
 * group with a hit only on its first step, or none, is plain time and joins what is before it.
 */
function tripletSpans(hits: readonly StepHits[], barTicks: number, stepTicks: number): Span[] {
  const group = Math.round(3 * stepTicks)
  // a triplet eighth is written as an eighth, two of them as a quarter
  const [single, double]: NoteLengthCode[] = group >= 16 ? ['e', 'q'] : ['s', 'e']
  const spans: { at: number; hits: StepHits | null; plain: number; pieces: Piece[] }[] = []
  const plain = (at: number, ticks: number, drums: StepHits | null) => {
    const before = spans[spans.length - 1]
    if (drums == null && before != null && before.plain > 0) before.plain += ticks
    else spans.push({ at, hits: drums, plain: ticks, pieces: [] })
  }
  const some = (drums: StepHits | undefined) => (drums != null && drums.size > 0 ? drums : null)
  for (let at = 0, step = 0; at < barTicks - TOLERANCE; at += group, step += 3) {
    // What is left when groups don't fill the bar is one plain stretch: hits in it start it.
    const whole = at + group <= barTicks + TOLERANCE
    const cells = [0, 1, 2].map((i) => some(hits[step + i]))
    if (!whole) {
      plain(at, barTicks - at, some(new Map(cells.flatMap((drums) => [...(drums ?? [])]))))
    } else if (cells[1] == null && cells[2] == null) {
      plain(at, group, cells[0])
    } else {
      const starts = [0, 1, 2].filter((i) => i === 0 || cells[i] != null)
      starts.forEach((i, k) => {
        const length = (starts[k + 1] ?? 3) - i
        const duration = length === 1 ? single : double
        const pieces = [{ duration, dotted: false, tuplet: 3 }]
        spans.push({ at: at + i * stepTicks, hits: cells[i], plain: 0, pieces })
      })
    }
  }
  return spans.map((span) => (span.plain > 0 ? { ...span, pieces: splitIntoNoteValues(span.plain) } : span))
}

export interface GridBeatFactory {
  beat(): Beat
  note(): Note
}

/**
 * The beats of a bar for a grid. A hit that was already there as hard keeps its note, and a beat
 * starting where one started before keeps its beat-level data (text, chord, lyrics, effects). The
 * last cell ends with the bar. `lineOf` places a drum on its line.
 */
export function writeDrumGrid(
  previous: readonly Beat[],
  hits: readonly StepHits[],
  { barTicks, stepTicks }: { barTicks: number; stepTicks: number },
  lineOf: (midi: number) => number,
  make: GridBeatFactory,
): Beat[] {
  const before = new Map<number, Beat>()
  const key = (ticks: number) => Math.round(ticks * 1000)
  let ticks = 0
  for (const beat of previous) {
    if (!before.has(key(ticks))) before.set(key(ticks), beat)
    ticks += ticksOf(beat)
  }
  const spans = (isTriplet(stepTicks) ? tripletSpans : straightSpans)(hits, barTicks, stepTicks)
  return spans.flatMap((span) =>
    span.pieces.map((piece, index) => {
      const old = index === 0 ? before.get(key(span.at)) : undefined
      const beat: Beat = old != null ? { ...old, effects: { ...old.effects } } : make.beat()
      beat.dotted = piece.dotted
      beat.doubleDotted = false
      beat.tuplet = piece.tuplet ?? null
      beat.empty = false
      const sounding = index === 0 && span.hits != null
      beat.duration = sounding ? piece.duration : `${piece.duration}r`
      beat.notes = sounding ? notesFor(span.hits!, old, lineOf, make) : []
      return beat
    }),
  )
}

function notesFor(
  drums: StepHits,
  old: Beat | undefined,
  lineOf: (midi: number) => number,
  make: GridBeatFactory,
): (Note | null)[] {
  const notes: (Note | null)[] = []
  for (const [midi, strength] of drums) {
    const line = lineOf(midi)
    if (line < 0) continue
    const kept = (old?.notes ?? []).find((note) => note != null && note.fret === midi && !note.tied)
    const note: Note = kept != null ? { ...kept, string: line } : { ...make.note(), fret: midi, string: line }
    if (strengthOf(note) !== strength) {
      note.ghost = strength === 'ghost'
      note.accentuated = strength === 'accent'
      note.heavyAccentuated = false
    }
    notes[line] = note
  }
  for (let line = 0; line < notes.length; line += 1) notes[line] ??= null
  return notes
}
