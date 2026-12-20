/**
 * The time map between a song and a recording of it (Big win 27): where each bar starts in
 * the recording, in playing order (a bar repeated twice is two entries). Pure.
 *
 * The map is a few anchors, "bar i of the play order starts at t seconds", set by tapping
 * along or by dragging bar lines on the waveform. Between two anchors the bars are spread
 * in proportion to their written length (so a 2/4 bar gets half a 4/4 bar's time and a
 * written tempo change keeps its ratio); before the first and after the last anchor the
 * nearest interval's tempo continues. Inside a bar time runs evenly: the playback clock
 * plays a bar at one tempo.
 */

/** A bar as it is played: its length in whole notes and the tempo it is written at. */
export interface WrittenBar {
  /** whole notes (4/4 = 1) */
  length: number
  bpm: number
}

/** [play-order index, seconds into the recording], sorted by index. */
export type TimeAnchor = readonly [number, number]

export interface AudioTimeMap {
  anchors: readonly TimeAnchor[]
}

/** Shortest bar the map allows (seconds), so dragging can't fold bars onto each other. */
export const MIN_BAR_SECONDS = 0.05

/** A bar's length at its written tempo, in seconds. */
export function writtenSeconds(bar: WrittenBar): number {
  return (bar.length * 240) / bar.bpm
}

/** A map that plays the song at its written tempo from `firstBarAt` seconds. */
export function uniformMap(firstBarAt = 0): AudioTimeMap {
  return { anchors: [[0, firstBarAt]] }
}

/** Written start of every bar (seconds from the first), one more for the song end. */
function writtenStarts(bars: readonly WrittenBar[]): number[] {
  const starts = [0]
  for (const bar of bars) starts.push(starts[starts.length - 1] + writtenSeconds(bar))
  return starts
}

/** Anchors inside the song, sorted, one per bar (the later one wins), in increasing time. */
export function cleanAnchors(anchors: readonly TimeAnchor[], barCount: number): TimeAnchor[] {
  const byIndex = new Map<number, number>()
  for (const [index, seconds] of anchors) {
    if (Number.isInteger(index) && index >= 0 && index <= barCount && Number.isFinite(seconds)) {
      byIndex.set(index, seconds)
    }
  }
  const sorted = [...byIndex.entries()].sort((a, b) => a[0] - b[0])
  // a later anchor earlier in time than one before it can't be played: drop it
  const kept: TimeAnchor[] = []
  for (const anchor of sorted) {
    const last = kept[kept.length - 1]
    if (last == null || anchor[1] - last[1] >= MIN_BAR_SECONDS * (anchor[0] - last[0])) kept.push(anchor)
  }
  return kept
}

/**
 * Where every bar starts in the recording (seconds), plus where the last one ends: one more
 * entry than `bars`. Start times can be negative (the recording starts in the middle of the
 * song); they always increase.
 */
export function barStarts(map: AudioTimeMap, bars: readonly WrittenBar[]): number[] {
  const written = writtenStarts(bars)
  const anchors = cleanAnchors(map.anchors, bars.length)
  if (anchors.length === 0) return written
  const starts: number[] = new Array(written.length)
  // the tempo factor (recording seconds per written second) left of the first, right of the last anchor
  const factor = (from: TimeAnchor, to: TimeAnchor) => (to[1] - from[1]) / (written[to[0]] - written[from[0]])
  const first = anchors[0]
  const last = anchors[anchors.length - 1]
  const before = anchors.length > 1 ? factor(first, anchors[1]) : 1
  const after = anchors.length > 1 ? factor(anchors[anchors.length - 2], last) : 1
  for (let i = 0; i <= first[0]; i += 1) starts[i] = first[1] - (written[first[0]] - written[i]) * before
  for (let a = 0; a + 1 < anchors.length; a += 1) {
    const from = anchors[a]
    const to = anchors[a + 1]
    const scale = factor(from, to)
    for (let i = from[0]; i <= to[0]; i += 1) starts[i] = from[1] + (written[i] - written[from[0]]) * scale
  }
  for (let i = last[0]; i < written.length; i += 1)
    starts[i] = last[1] + (written[i] - written[last[0]]) * after
  return starts
}

/** A bar's length in the recording (seconds), never below `MIN_BAR_SECONDS`. */
export function barDuration(starts: readonly number[], index: number): number {
  return Math.max(MIN_BAR_SECONDS, starts[index + 1] - starts[index])
}

/** The tempo a bar plays at to follow the recording (quarter notes per minute at speed 1). */
export function barTempo(starts: readonly number[], bars: readonly WrittenBar[], index: number): number {
  return (bars[index].length * 240) / barDuration(starts, index)
}

/** Seconds into the recording at `whole` whole notes into bar `index`. */
export function secondsAt(
  starts: readonly number[],
  bars: readonly WrittenBar[],
  index: number,
  whole: number,
): number {
  const length = bars[index]?.length ?? 1
  return starts[index] + (whole / length) * barDuration(starts, index)
}

/** The bar playing at `seconds` and how far into it (whole notes); clamped to the song. */
export function positionAt(
  starts: readonly number[],
  bars: readonly WrittenBar[],
  seconds: number,
): { index: number; whole: number } {
  if (bars.length === 0) return { index: 0, whole: 0 }
  let low = 0
  let high = bars.length - 1
  while (low < high) {
    const middle = Math.ceil((low + high) / 2)
    if (starts[middle] <= seconds) low = middle
    else high = middle - 1
  }
  const fraction = (seconds - starts[low]) / barDuration(starts, low)
  return { index: low, whole: Math.min(1, Math.max(0, fraction)) * bars[low].length }
}

/**
 * Moves the start of bar `index` to `seconds` (dragging its line): it becomes an anchor,
 * kept between its neighbours. The bars around it spread out to the next anchors.
 */
export function moveBarLine(
  map: AudioTimeMap,
  bars: readonly WrittenBar[],
  index: number,
  seconds: number,
): AudioTimeMap {
  const starts = barStarts(map, bars)
  const anchors = cleanAnchors(map.anchors, bars.length).filter(([i]) => i !== index)
  const previous = [...anchors].reverse().find(([i]) => i < index)
  const next = anchors.find(([i]) => i > index)
  let lowest = -Infinity
  let highest = Infinity
  if (previous != null) lowest = previous[1] + MIN_BAR_SECONDS * (index - previous[0])
  if (next != null) highest = next[1] - MIN_BAR_SECONDS * (next[0] - index)
  // the only anchor moved: the whole map moves with it, at the same tempo
  if (anchors.length === 0) {
    return map.anchors.length > 0 ? shiftMap(map, seconds - starts[index]) : { anchors: [[index, seconds]] }
  }
  const clamped = Math.min(highest, Math.max(lowest, seconds))
  return { anchors: cleanAnchors([...anchors, [index, clamped]], bars.length) }
}

/** Takes an anchor out (at least one stays). */
export function removeAnchor(map: AudioTimeMap, index: number): AudioTimeMap {
  const anchors = map.anchors.filter(([i]) => i !== index)
  return anchors.length === 0 ? map : { anchors }
}

/** Every bar later or earlier by `seconds`. */
export function shiftMap(map: AudioTimeMap, seconds: number): AudioTimeMap {
  return { anchors: map.anchors.map(([index, at]) => [index, at + seconds] as const) }
}

/**
 * How many taps a bar gets when tapping along: its beats in the meter's pulse (a quarter in
 * x/4, a dotted quarter in 6/8, 9/8, 12/8, an eighth in 5/8 or 7/8), at least one.
 */
export function tapsInBar(numerator: number, denominator: number): number {
  if (denominator >= 8 && numerator % 3 === 0 && numerator > 3) return numerator / 3
  if (denominator === 2) return numerator * 2
  return Math.max(1, numerator)
}

/**
 * A map from taps: `taps[k]` is when the player tapped beat k, counted from the first beat
 * of bar `fromIndex` through the bars' `beats` (taps per bar). Every bar whose first beat was
 * tapped becomes an anchor, at the time straight lines through the taps of about a bar before
 * and after it give (`fittedAt`: evens out the tapping's jitter, keeps tempo changes).
 */
export function mapFromTaps(
  taps: readonly number[],
  beats: readonly number[],
  fromIndex = 0,
): AudioTimeMap | null {
  if (taps.length < 2) return null
  const anchors: TimeAnchor[] = []
  let beat = 0
  for (let index = fromIndex; index < beats.length && beat < taps.length; index += 1) {
    const window = Math.max(2, beats[index])
    anchors.push([index, fittedAt(taps, beat, window)])
    beat += beats[index]
  }
  // the end of the last bar tapped (all or most of it) is an anchor too, so its length is known
  const index = fromIndex + anchors.length
  const untapped = beat - taps.length
  if (index <= beats.length && (untapped <= beats[index - 1] / 2 || anchors.length === 1)) {
    anchors.push([index, beat < taps.length ? fittedAt(taps, beat, 2) : extrapolate(taps, beat)])
  }
  return anchors.length > 0 ? { anchors: cleanAnchors(anchors, beats.length) } : null
}

/**
 * A tap's time evened out: the mean of two least-squares lines, one through the taps up to it
 * and one through the taps from it (`window` beats each), both read at the tap. Two one-sided
 * lines follow a tempo change at the tap exactly, where one line across it would cut the corner.
 */
function fittedAt(taps: readonly number[], beat: number, window: number): number {
  const before = lineAt(taps, Math.max(0, beat - window), beat, beat)
  const after = lineAt(taps, beat, Math.min(taps.length - 1, beat + window), beat)
  if (before == null && after == null) return taps[beat]
  if (before == null || after == null) return (before ?? after)!
  return (before + after) / 2
}

/** The least-squares line through taps `from`…`to` read at `beat`; null for fewer than 3 taps. */
function lineAt(taps: readonly number[], from: number, to: number, beat: number): number | null {
  const n = to - from + 1
  if (n < 3) return null
  let sumX = 0
  let sumY = 0
  let sumXX = 0
  let sumXY = 0
  for (let k = from; k <= to; k += 1) {
    sumX += k
    sumY += taps[k]
    sumXX += k * k
    sumXY += k * taps[k]
  }
  const slope = (n * sumXY - sumX * sumY) / (n * sumXX - sumX * sumX)
  return (sumY - slope * sumX) / n + slope * beat
}

/** One beat past the last tap, at the last taps' pace. */
function extrapolate(taps: readonly number[], beat: number): number {
  const last = taps.length - 1
  const pace = (taps[last] - taps[Math.max(0, last - 4)]) / Math.max(1, Math.min(4, last))
  return taps[last] + (beat - last) * pace
}
