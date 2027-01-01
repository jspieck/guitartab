import type { ChordLineEntry, MeasureMetaInfo } from '../types/song'
import Duration from './duration'

/**
 * The song's chord line (Big win 53): chords that belong to the song, not to a track. Each bar
 * lists the changes in it (`measureMeta[bar].chords`, tick 0 = the bar's start, whole = 64,
 * sorted); a chord lasts until the next one. Pure: reads bar settings, returns new lists.
 *
 * An entry past the bar's end (the bar was made shorter) is ignored, not deleted: it comes back
 * when the bar gets its length again.
 */

/** Written where the line goes silent: the chord before would carry on otherwise. */
export const NO_CHORD = 'N.C.'

type Metas = readonly MeasureMetaInfo[]

export interface ChordSpan {
  name: string
  /** ticks from the song's start */
  start: number
  end: number
}

/** The bar's chord changes that fall inside it. */
export function chordsOfBar(meta: MeasureMetaInfo | undefined): ChordLineEntry[] {
  const chords = meta?.chords
  if (!Array.isArray(chords) || chords.length === 0) return []
  const length = Duration.getDurationOfBar(meta!)
  return chords.filter(({ tick, name }) => tick >= 0 && tick < length && Boolean(name))
}

export function hasChordLine(metas: Metas): boolean {
  return metas.some((meta) => chordsOfBar(meta).length > 0)
}

/** Ticks from the song's start to every bar, and to its end (the last entry). */
export function barStarts(metas: Metas): number[] {
  const starts = [0]
  metas.forEach((meta, bar) => starts.push(starts[bar] + Duration.getDurationOfBar(meta)))
  return starts
}

/** The bar a song position is in and the ticks into it (the end counts as the last bar's). */
export function barPosition(starts: readonly number[], at: number): { bar: number; tick: number } {
  let bar = starts.length - 2
  while (bar > 0 && starts[bar] > at) bar -= 1
  return { bar: Math.max(0, bar), tick: at - (starts[bar] ?? 0) }
}

/** Every chord with its end; silence ("N.C.") is a span too, the time before the first chord isn't. */
export function chordSpans(metas: Metas): ChordSpan[] {
  const starts = barStarts(metas)
  const spans = metas.flatMap((meta, bar) =>
    chordsOfBar(meta).map(({ tick, name }) => ({ name, start: starts[bar] + tick, end: 0 })),
  )
  const songEnd = starts[starts.length - 1]
  spans.forEach((span, i) => (span.end = spans[i + 1]?.start ?? songEnd))
  return spans
}

/** The chord sounding at a tick of a bar (`before`: strictly before it), or null. */
export function chordLineAt(
  metas: Metas,
  bar: number,
  tick: number,
  before = false,
): { bar: number; tick: number; name: string } | null {
  for (let at = Math.min(bar, metas.length - 1); at >= 0; at -= 1) {
    const reached = chordsOfBar(metas[at]).filter(
      (entry) => at < bar || (before ? entry.tick < tick : entry.tick <= tick),
    )
    const last = reached[reached.length - 1]
    if (last) return { bar: at, tick: last.tick, name: last.name }
  }
  return null
}

/** The bars whose chords an edit changes, with their new lists (empty = none). */
export type ChordLineChange = Map<number, ChordLineEntry[]>

/** From changed spans (start and name) back to bars. Entries past a bar's end stay as they are. */
function changeTo(metas: Metas, entries: readonly { start: number; name: string }[]): ChordLineChange {
  const starts = barStarts(metas)
  const perBar: ChordLineEntry[][] = metas.map(() => [])
  let sounding = false
  for (const { start, name } of [...entries].sort((a, b) => a.start - b.start)) {
    // silence is only written after a chord, and once
    if (name === NO_CHORD && !sounding) continue
    sounding = name !== NO_CHORD
    const { bar, tick } = barPosition(starts, start)
    perBar[bar].push({ tick, name })
  }
  const change: ChordLineChange = new Map()
  metas.forEach((meta, bar) => {
    const length = starts[bar + 1] - starts[bar]
    const past = (meta.chords ?? []).filter(({ tick }) => tick >= length)
    const now = [...perBar[bar], ...past]
    if (JSON.stringify(now) !== JSON.stringify(meta.chords ?? [])) change.set(bar, now)
  })
  return change
}

const entriesOf = (metas: Metas) => chordSpans(metas).map(({ start, name }) => ({ start, name }))

/**
 * Writes a chord at `at` (song ticks). On a chord's start it takes that chord's place; inside
 * one it ends it there. With an `end`, what sounded there before goes on from it.
 */
export function placeChord(metas: Metas, at: number, name: string, end?: number): ChordLineChange {
  const spans = chordSpans(metas)
  const songEnd = barStarts(metas)[metas.length]
  const until = end ?? spans.find(({ start }) => start > at)?.start ?? songEnd
  const kept = entriesOf(metas).filter(({ start }) => start < at || start >= until)
  const entries = [...kept, { start: at, name }]
  if (until < songEnd && !kept.some(({ start }) => start === until)) {
    const after = spans.find((span) => span.start <= until && until < span.end)
    entries.push({ start: until, name: after?.name ?? NO_CHORD })
  }
  return changeTo(metas, entries)
}

/** Takes the chord starting at `at` out; the one before it carries on. */
export function removeChord(metas: Metas, at: number): ChordLineChange {
  return changeTo(
    metas,
    entriesOf(metas).filter(({ start }) => start !== at),
  )
}

/**
 * Lets the chord starting at `at` end at `end`. The next chord starts there then (earlier or
 * later); chords it grows over go. At the line's end, a shorter chord is followed by silence.
 */
export function resizeChord(metas: Metas, at: number, end: number): ChordLineChange {
  const spans = chordSpans(metas)
  const index = spans.findIndex(({ start }) => start === at)
  const songEnd = barStarts(metas)[metas.length]
  const to = Math.min(songEnd, end)
  if (index < 0 || to <= at || to === spans[index].end) return new Map()
  const entries = entriesOf(metas).filter(({ start }) => start <= at || start > spans[index].end)
  const next = spans[index + 1]
  if (to < spans[index].end) entries.push({ start: to, name: next?.name ?? NO_CHORD })
  else {
    const over = spans.find((span) => span.start <= to && to < span.end)
    const rest = entries.filter(({ start }) => start <= at || start > to)
    return changeTo(metas, over ? [...rest, { start: to, name: over.name }] : rest)
  }
  return changeTo(metas, entries)
}

/** A whole new line: the chord changes of every bar. Repeats of the same chord are left out. */
export function chordLineOf(metas: Metas, bars: readonly (readonly ChordLineEntry[])[]): ChordLineChange {
  const starts = barStarts(metas)
  const entries = metas.flatMap((_, bar) =>
    (bars[bar] ?? [])
      .filter(({ tick }) => tick < starts[bar + 1] - starts[bar])
      .map(({ tick, name }) => ({ start: starts[bar] + tick, name })),
  )
  return changeTo(
    metas,
    entries.filter(({ name }, i) => i === 0 || entries[i - 1].name !== name),
  )
}

/** The chord names of every bar, changes only ("N.C." left out): a progression as text needs them. */
export function chordNamesPerBar(metas: Metas): string[][] {
  return metas.map((meta) =>
    chordsOfBar(meta)
      .map(({ name }) => name)
      .filter((name) => name !== NO_CHORD),
  )
}
