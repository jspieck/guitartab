/**
 * The rhythm and notes of an easy version of a part (audit Big win 40). Pure: the arrange
 * commands read the bars into `SourceEvent`s, simplify each bar here and write the result as
 * a new track (fingered again by `utils/fingering.ts`).
 *
 * Every onset moves to the nearest point of a grid (eighths or quarters); where several land
 * on one point, the one closest to it stays, so fast fills thin out to the grid. Chords keep
 * their lowest note (the root, usually) and their top note (the melody). Notes last until the
 * next kept onset or their own end; whatever no plain note value can say becomes a rest.
 */

export interface SourceEvent {
  /** Start in ticks from the bar start (a whole note is 64). */
  start: number
  /** Length in ticks. */
  length: number
  /** Sounding pitches; empty for a rest. */
  pitches: number[]
  /** Every note is tied from the beat before (no new attack). */
  tied?: boolean
  /** Index of the source beat (to carry chord names, text, lyrics). */
  source: number
}

export interface EasyOptions {
  /** Grid in ticks: 8 = eighths, 16 = quarters. */
  grid: number
  /** Keep the lowest and top note of a chord, or only the top note. */
  keep: 'bass-and-top' | 'top'
}

export interface EasyBeat {
  /** Ticks of a plain note value (64 = whole), dotted when `dotted`. */
  ticks: number
  dotted: boolean
  /** Empty for a rest. */
  pitches: number[]
  /** Source beats that start within this beat's grid slot (their chord names, text, lyrics). */
  sources: number[]
}

/** Plain and dotted note values in ticks, longest first. */
const VALUES: readonly { ticks: number; base: number; dotted: boolean }[] = [64, 32, 16, 8, 4, 2, 1].flatMap(
  (base) => [
    ...(base < 64 ? [{ ticks: base * 1.5, base, dotted: true }] : []),
    { ticks: base, base, dotted: false },
  ],
)

/** `ticks` as plain and dotted note values, longest first. */
export function splitTicks(ticks: number): { base: number; dotted: boolean }[] {
  const parts: { base: number; dotted: boolean }[] = []
  let left = ticks
  while (left >= 1) {
    const value = VALUES.find((one) => one.ticks <= left + 1e-9)!
    parts.push({ base: value.base, dotted: value.dotted })
    left -= value.ticks
  }
  return parts
}

function keptPitches(pitches: number[], keep: EasyOptions['keep']): number[] {
  const sorted = [...new Set(pitches)].sort((a, b) => a - b)
  if (sorted.length <= 1) return sorted
  const top = sorted[sorted.length - 1]
  return keep === 'top' ? [top] : [sorted[0], top]
}

interface Onset {
  distance: number
  start: number
  pitches: number[]
  end: number
}

/** Per grid point: the onset closest to it (several voices starting together merge). */
function onsetsOnGrid(events: readonly SourceEvent[], slots: number, grid: number) {
  const chosen: Onset[] = []
  const sourcesBySlot: number[][] = Array.from({ length: slots }, () => [])
  for (const event of events) {
    const slot = Math.round(event.start / grid)
    if (slot >= slots) continue
    sourcesBySlot[slot].push(event.source)
    // A tie carries a note over the barline: the easy version strikes it again on the downbeat.
    const attack = event.pitches.length > 0 && (!event.tied || event.start === 0)
    if (!attack) continue
    const distance = Math.abs(event.start - slot * grid)
    const current = chosen[slot]
    const end = event.start + event.length
    if (current == null || distance < current.distance) {
      chosen[slot] = { distance, start: event.start, pitches: [...event.pitches], end }
    } else if (event.start === current.start) {
      current.pitches.push(...event.pitches)
      current.end = Math.max(current.end, end)
    }
  }
  return { chosen, sourcesBySlot }
}

/** One bar of the easy version; the beats fill exactly `barTicks`. */
export function simplifyBar(
  events: readonly SourceEvent[],
  barTicks: number,
  options: EasyOptions,
): EasyBeat[] {
  const { grid } = options
  const slots = Math.ceil(barTicks / grid - 1e-9)
  const { chosen, sourcesBySlot } = onsetsOnGrid(events, slots, grid)

  const beats: EasyBeat[] = []
  const push = (ticks: number, pitches: number[], sources: number[]) => {
    splitTicks(ticks).forEach(({ base, dotted }, i) => {
      // Only the first piece is struck; the rest of a long note is a rest (no ties to keep).
      beats.push({ ticks: base, dotted, pitches: i === 0 ? pitches : [], sources: i === 0 ? sources : [] })
    })
  }
  let at = 0
  let restSources: number[] = []
  for (let slot = 0; slot < slots; slot += 1) {
    const start = slot * grid
    const one = chosen[slot]
    if (one == null) {
      restSources.push(...sourcesBySlot[slot])
      continue
    }
    if (start > at) {
      push(start - at, [], restSources)
    }
    restSources = []
    let next = slot + 1
    while (next < slots && chosen[next] == null) next += 1
    const nextStart = Math.min(barTicks, next * grid)
    // At least one grid step, at most until its own end (rounded to the grid) or the next onset.
    const ownEnd = Math.max(start + grid, Math.round(one.end / grid) * grid)
    const end = Math.min(nextStart, ownEnd, barTicks)
    push(end - start, keptPitches(one.pitches, options.keep), sourcesBySlot[slot])
    at = end
  }
  if (barTicks > at) push(barTicks - at, [], restSources)
  return beats
}
