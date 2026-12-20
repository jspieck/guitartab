import type { RenderPlan } from '../audioExport/renderPlan'

/**
 * When each beat of the shown voice starts in the video, and where the playhead and the
 * scrolled sheet are at any time. Built from the audio render's plan, so picture and sound
 * use the same timeline (repeats, tempo changes, count-in, practice speed). Pure.
 */

export interface TimelineBeat {
  /** seconds from the video start */
  time: number
  end: number
  blockId: number
  beatId: number
}

export interface BeatGeometry {
  /** playhead x on the beat, in sheet coordinates */
  x: number
  /** the row (band) the beat is drawn in */
  row: number
}

const EPSILON = 1e-6

/**
 * Every beat of the shown voice that sounds in the plan. `beatLengths(blockId)` gives the
 * voice's beat lengths in whole notes; `offset` shifts everything (the title card).
 */
export function buildBeatTimeline(
  plan: RenderPlan,
  beatLengths: (blockId: number) => readonly number[],
  offset = 0,
): TimelineBeat[] {
  const beats: TimelineBeat[] = []
  for (const bar of plan.bars) {
    let position = 0
    beatLengths(bar.blockId).forEach((length, beatId) => {
      const start = position
      position += length
      if (start < bar.from - EPSILON || start >= bar.to - EPSILON) return
      const end = Math.min(position, bar.to)
      beats.push({
        time: offset + bar.start + (start - bar.from) * bar.secondsPerWhole,
        end: offset + bar.start + (end - bar.from) * bar.secondsPerWhole,
        blockId: bar.blockId,
        beatId,
      })
    })
  }
  return beats
}

/** The index of the beat sounding at `time` (the last one started), -1 before the first. */
export function beatIndexAt(beats: readonly TimelineBeat[], time: number): number {
  let low = 0
  let high = beats.length - 1
  let found = -1
  while (low <= high) {
    const middle = (low + high) >> 1
    if (beats[middle].time <= time + EPSILON) {
      found = middle
      low = middle + 1
    } else high = middle - 1
  }
  return found
}

export interface PlayheadState {
  x: number
  row: number
  /** the beat sounding (-1 before the first: the playhead waits on it) */
  index: number
}

/**
 * The playhead at `time`: on the sounding beat's digits, gliding to the next beat while the
 * beat lasts (as in the app). At the end of a row (or before a jump back) it glides to the
 * end of the bar instead. Null without beats.
 */
export function playheadAt(
  beats: readonly TimelineBeat[],
  time: number,
  geometry: (beat: TimelineBeat) => BeatGeometry | null,
  barEnd: (blockId: number) => number,
): PlayheadState | null {
  if (beats.length === 0) return null
  const index = beatIndexAt(beats, time)
  const current = beats[Math.max(0, index)]
  const at = geometry(current)
  if (at == null) return null
  if (index === -1) return { x: at.x, row: at.row, index }
  const next = beats[index + 1]
  const nextAt = next != null ? geometry(next) : null
  let target = nextAt != null && nextAt.row === at.row && nextAt.x > at.x ? nextAt.x : barEnd(current.blockId)
  if (!(target > at.x)) target = at.x
  const length = current.end - current.time
  const fraction = length > EPSILON ? Math.min(1, Math.max(0, (time - current.time) / length)) : 1
  return { x: at.x + (target - at.x) * fraction, row: at.row, index }
}

/** Times at which the playing row changes (the first entry is the first beat's row at time 0). */
export function rowChanges(
  beats: readonly TimelineBeat[],
  geometry: (beat: TimelineBeat) => BeatGeometry | null,
): { time: number; row: number }[] {
  const changes: { time: number; row: number }[] = []
  for (const beat of beats) {
    const row = geometry(beat)?.row
    if (row == null) continue
    if (changes.length === 0) changes.push({ time: 0, row })
    else if (changes[changes.length - 1].row !== row) changes.push({ time: beat.time, row })
  }
  return changes
}

function easeInOut(fraction: number): number {
  return fraction < 0.5 ? 2 * fraction * fraction : 1 - (-2 * fraction + 2) ** 2 / 2
}

/**
 * The sheet's scroll position at `time`: the playing row's top (`topOf(row)`), reached by an
 * eased scroll of `duration` seconds that ends just after the row changes (`lead` seconds of
 * it before), so the new row is in place when its first beat plays.
 */
export function scrollAt(
  changes: readonly { time: number; row: number }[],
  time: number,
  topOf: (row: number) => number,
  duration = 0.45,
  lead = 0.3,
): number {
  if (changes.length === 0) return 0
  let index = 0
  while (index + 1 < changes.length && changes[index + 1].time - lead <= time) index += 1
  const target = topOf(changes[index].row)
  if (index === 0) return target
  const elapsed = time - (changes[index].time - lead)
  if (elapsed >= duration) return target
  const from = topOf(changes[index - 1].row)
  return from + (target - from) * easeInOut(Math.max(0, elapsed) / duration)
}

/**
 * Where the zoomed (portrait) view's left edge wants to be: the playhead a third into the
 * view, kept inside the sheet.
 */
export function cameraTarget(playheadX: number, viewWidth: number, left: number, right: number): number {
  const wanted = playheadX - viewWidth * 0.35
  return Math.min(Math.max(wanted, left), Math.max(left, right - viewWidth))
}

/** "1:05" for the frame header's clock. */
export function clock(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds))
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}
