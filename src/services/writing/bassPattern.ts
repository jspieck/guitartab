import type { ParsedChord } from '../../utils/musicTheory'

/**
 * A bass line from chord changes (audit Big win 44), pure: the bass notes and their lengths
 * per bar; `bassLine.ts` puts them on a bass track. Three styles:
 *
 *   roots      the chord's bass note, held until the chord changes or the bar ends
 *   rootFifth  root and fifth in turn, two beats each (country, polka, ballads)
 *   walking    a note per beat: root, chord tones upwards, and a half step into the next chord
 */

export type BassStyle = 'roots' | 'rootFifth' | 'walking'

export interface ChordChange {
  /** Ticks from the bar start (whole note = 64). */
  at: number
  /** null: no chord ("N.C."), the bass rests. */
  chord: ParsedChord | null
}

export interface BarChords {
  ticks: number
  /** Length of one beat (a quarter in 4/4, a dotted quarter in 6/8). */
  beatTicks: number
  /** In time order; a bar without changes before the first chord is a rest. */
  changes: ChordChange[]
}

export interface BassEvent {
  ticks: number
  /** MIDI pitch, null for a rest. */
  pitch: number | null
}

/** E1, the open low string of a 4-string bass. */
export const LOWEST_BASS = 28
/** Chord tones above this go an octave down (the line stays below the guitar). */
const HIGHEST_TONE = 52

/** A pitch class in the bass's lowest octave, E1 (28) to D#2 (39). */
export function lowBass(pc: number): number {
  return LOWEST_BASS + ((((pc - 4) % 12) + 12) % 12)
}

interface Span {
  bar: number
  ticks: number
  chord: ParsedChord | null
}

function spansOf(bars: readonly BarChords[]): Span[] {
  const spans: Span[] = []
  bars.forEach((bar, index) => {
    const firstAt = bar.changes[0]?.at ?? bar.ticks
    if (firstAt > 0) spans.push({ bar: index, ticks: firstAt, chord: null })
    bar.changes.forEach((change, i) => {
      const end = Math.min(bar.ticks, bar.changes[i + 1]?.at ?? bar.ticks)
      if (end > change.at) spans.push({ bar: index, ticks: end - change.at, chord: change.chord })
    })
  })
  return spans
}

/** The chord's tones above its root as pitches, upwards, ending on the octave. */
function toneLadder(chord: ParsedChord): number[] {
  const root = lowBass(chord.root)
  const steps = [...new Set(chord.intervals.map((interval) => interval % 12))].filter((step) => step > 0)
  steps.sort((a, b) => a - b)
  return [...steps, 12].map((step) => {
    const pitch = root + step
    return pitch > HIGHEST_TONE ? pitch - 12 : pitch
  })
}

function fifthOf(chord: ParsedChord): number {
  const fifth = chord.intervals.find(
    (interval) => interval % 12 === 7 || interval % 12 === 6 || interval % 12 === 8,
  )
  return lowBass(chord.root) + (fifth != null ? fifth % 12 : 7)
}

/** A half step into `target` from the side `from` is on (below it when there is no room). */
function approach(target: number, from: number): number {
  if (from > target || target - 1 < LOWEST_BASS) return target + 1
  return target - 1
}

function spanNotes(span: Span, style: BassStyle, beat: number, next: ParsedChord | null): BassEvent[] {
  const chord = span.chord
  if (chord == null) return [{ ticks: span.ticks, pitch: null }]
  const bass = lowBass(chord.bass)
  if (style === 'roots') return [{ ticks: span.ticks, pitch: bass }]
  if (style === 'rootFifth') {
    const unit = 2 * beat
    const notes: BassEvent[] = []
    for (let at = 0; at < span.ticks; at += unit) {
      notes.push({
        ticks: Math.min(unit, span.ticks - at),
        pitch: notes.length % 2 === 0 ? bass : fifthOf(chord),
      })
    }
    // a short last piece joins the note before
    const last = notes[notes.length - 1]
    if (notes.length > 1 && last.ticks < beat) {
      notes.pop()
      notes[notes.length - 1].ticks += last.ticks
    }
    return notes
  }
  // Walking: one note a beat; what is left of a beat lengthens the last note.
  const count = Math.max(1, Math.floor(span.ticks / beat))
  const ladder = toneLadder(chord)
  const pitches = [bass]
  for (let i = 1; i < count; i += 1) pitches.push(ladder[(i - 1) % ladder.length])
  if (count >= 2 && next != null && next.bass !== chord.bass) {
    pitches[count - 1] = approach(lowBass(next.bass), pitches[count - 2])
  }
  const notes = pitches.map((pitch) => ({ ticks: beat, pitch }))
  notes[count - 1].ticks += span.ticks - count * beat
  return notes
}

/** The bass notes of every bar for the chord changes, in the style. */
export function bassLine(bars: readonly BarChords[], style: BassStyle): BassEvent[][] {
  const spans = spansOf(bars)
  const result: BassEvent[][] = bars.map(() => [])
  spans.forEach((span, i) => {
    const next = spans[i + 1]?.chord ?? null
    result[span.bar].push(...spanNotes(span, style, bars[span.bar].beatTicks, next))
  })
  return result
}

/** One beat of a time signature in ticks: a dotted quarter in 6/8, 9/8, 12/8; else the denominator's note. */
export function beatTicksOf(numerator: number, denominator: number): number {
  if (denominator === 8 && numerator > 3 && numerator % 3 === 0) return 24
  return 64 / denominator
}
