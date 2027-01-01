import type { Beat, ChordLineEntry, MeasureMetaInfo } from '../../types/song'
import { isClef, type Clef } from '../../utils/clefs'
import { cloneData } from '../editor/editCommands'

/**
 * Putting a song's bars into another order (Big win 53): moving, duplicating, inserting and
 * deleting sections are all "the new song is this list of bars". Pure: it works on plain data
 * and never changes what it is given (a bar that has to differ is copied first).
 *
 * What a bar says about the bars around it is put right at every seam, where two bars meet
 * that weren't neighbours before:
 * - The tempo, the clef and the chord still going on are written out at the seam when they
 *   would change otherwise. A time signature sign appears where the signature changes.
 * - Ties over a seam stay only when the same note (string and fret) ends the bar before.
 * - Repeats stay on as long as their bars still stand together. Otherwise the bars that stayed
 *   keep the repeat and the bars that left are plain. A repeat with voltas that isn't whole and
 *   in order any more loses its signs. A copy keeps only repeats it holds completely.
 * - Segno, coda, fine, D.C. and D.S. move with their bar; copies don't get them (each sign
 *   exists once).
 */

/** A bar of the song as it is now. */
export interface KeptBar {
  from: number
  /** an additional copy of the bar; the original may be elsewhere in the list */
  copy?: boolean
  /** the bar was picked up and put somewhere else (decides which part of a torn repeat stays) */
  moved?: boolean
}

/** A bar that isn't in the song yet. */
export interface NewBar {
  meta: MeasureMetaInfo
  /** voices per track; a missing track gets rests */
  tracks: (Beat[][] | undefined)[]
  /** belongs to the bar before it: the repeat ending there ends here now (a section made longer) */
  joinsRepeat?: boolean
}

export type BarItem = KeptBar | NewBar

const isKept = (item: BarItem | undefined): item is KeptBar => item != null && 'from' in item

/** True where the bar before isn't the one it had before. */
export function isSeam(items: readonly BarItem[], index: number): boolean {
  const item = items[index]
  if (!isKept(item)) return true
  if (index === 0) return item.from !== 0
  const previous = items[index - 1]
  return !isKept(previous) || previous.from !== item.from - 1 || Boolean(previous.copy) !== Boolean(item.copy)
}

// --- Repeats -----------------------------------------------------------------------------

interface RepeatGroup {
  start: number
  end: number
  voltas: boolean
}

/** The bars each repeat covers, as playback reads them (`playOrder.ts`), last endings included. */
export function repeatGroups(metas: readonly MeasureMetaInfo[]): RepeatGroup[] {
  const groups = new Map<number, RepeatGroup>()
  let start = 0
  metas.forEach((meta, bar) => {
    if (meta.repeatOpen) start = bar
    if (meta.repeatClose == null) return
    let end = bar
    while (metas[end + 1]?.repeatAlternative != null && !metas[end + 1].repeatOpen) end += 1
    groups.set(start, { start, end, voltas: false })
  })
  for (const group of groups.values())
    group.voltas = metas.slice(group.start, group.end + 1).some((meta) => meta.repeatAlternative != null)
  return [...groups.values()]
}

function clearRepeat(meta: MeasureMetaInfo): void {
  meta.repeatOpen = false
  delete meta.repeatClose
  delete meta.repeatAlternative
}

/** The positions of one occurrence of a group: its originals, or one run of copies. */
interface Occurrence {
  positions: number[]
  copy: boolean
}

function occurrences(items: readonly BarItem[], group: RepeatGroup): Occurrence[] {
  const originals: number[] = []
  const copies: number[][] = []
  items.forEach((item, position) => {
    if (!isKept(item) || item.from < group.start || item.from > group.end) return
    if (!item.copy) originals.push(position)
    else if (isSeam(items, position) || copies.length === 0 || item.from === group.start)
      copies.push([position])
    else copies[copies.length - 1].push(position)
  })
  const found = copies.map((positions) => ({ positions, copy: true }))
  return originals.length > 0 ? [{ positions: originals, copy: false }, ...found] : found
}

/** The part of a repeat's bars that stays one: all of them while they stand together. */
function corePositions(items: readonly BarItem[], positions: readonly number[]): number[] {
  const moved = positions.filter((position) => (items[position] as KeptBar).moved)
  const stayed = positions.filter((position) => !(items[position] as KeptBar).moved)
  if (moved.length === 0 || stayed.length === 0) return [...positions]
  const own = new Set(positions)
  const [first, last] = [Math.min(...positions), Math.max(...positions)]
  for (let position = first; position <= last; position += 1)
    if (!own.has(position) && isKept(items[position])) return stayed
  return [...positions]
}

function inOrder(items: readonly BarItem[], positions: readonly number[]): boolean {
  return positions.every(
    (position, i) =>
      i === 0 || (items[position] as KeptBar).from === (items[positions[i - 1]] as KeptBar).from + 1,
  )
}

/** Writes the repeat signs into `metas` (copies already); returns how many repeats were lost or cut. */
function placeRepeats(
  source: readonly MeasureMetaInfo[],
  items: readonly BarItem[],
  metas: MeasureMetaInfo[],
): number {
  const groups = repeatGroups(source)
  const grouped = new Set<number>()
  for (const group of groups) for (let bar = group.start; bar <= group.end; bar += 1) grouped.add(bar)
  let torn = 0
  items.forEach((item, position) => {
    if (isKept(item) && (grouped.has(item.from) || item.copy)) clearRepeat(metas[position])
  })

  for (const group of groups) {
    const size = group.end - group.start + 1
    for (const { positions, copy } of occurrences(items, group)) {
      const core = corePositions(items, positions)
      const whole = core.length === size && inOrder(items, positions)
      if (copy && !whole) continue
      const own = new Set(core)
      const first = core[0]
      let last = core[core.length - 1]
      const between = items.slice(first, last + 1).filter((_, i) => !own.has(first + i))
      // another repeat ended up inside: players can't nest them
      const nested = between.some((item) =>
        isKept(item)
          ? grouped.has(item.from) && (item.from < group.start || item.from > group.end)
          : item.meta.repeatClose != null || item.meta.repeatOpen,
      )
      if (group.voltas) {
        const firstEnding = positions.find(
          (position) => source[(items[position] as KeptBar).from].repeatAlternative != null,
        )!
        const endingsWhole = last - firstEnding === positions.length - 1 - positions.indexOf(firstEnding)
        if (!whole || nested || !endingsWhole) {
          torn += 1
          continue
        }
      } else if (nested) {
        torn += 1
        continue
      }
      if (core.length < positions.length) torn += 1

      if (whole) {
        for (const position of core) {
          const { repeatOpen, repeatClose, repeatAlternative } = source[(items[position] as KeptBar).from]
          const meta = metas[position]
          meta.repeatOpen = repeatOpen
          if (repeatClose != null) meta.repeatClose = repeatClose
          if (repeatAlternative != null) meta.repeatAlternative = repeatAlternative
        }
      } else {
        const counts = source.slice(group.start, group.end + 1).flatMap((meta) => meta.repeatClose ?? [])
        metas[last].repeatClose = counts[counts.length - 1]
      }
      // A repeat without an opening sign starts at the song's first bar; anywhere else it needs one.
      if (first > 0 || source[group.start].repeatOpen) metas[first].repeatOpen = true

      const closing = metas[last].repeatClose
      if (!group.voltas && closing != null) {
        const end = last
        for (let next = items[last + 1]; next != null && !isKept(next) && next.joinsRepeat;) {
          last += 1
          next = items[last + 1]
        }
        if (last !== end) {
          delete metas[end].repeatClose
          metas[last].repeatClose = closing
        }
      }
    }
  }
  return torn
}

// --- Bar settings ------------------------------------------------------------------------

/** What holds from a bar on until something else is written: per bar, the value in effect. */
function inEffect<T>(count: number, written: (bar: number) => T | undefined, start: T): T[] {
  const values: T[] = []
  let value = start
  for (let bar = 0; bar < count; bar += 1) {
    value = written(bar) ?? value
    values.push(value)
  }
  return values
}

function placeTempo(source: readonly MeasureMetaInfo[], items: readonly BarItem[], metas: MeasureMetaInfo[]) {
  const before = inEffect<number | null>(source.length, (bar) => source[bar].bpm, null)
  let running: number | null = null
  items.forEach((item, position) => {
    const meta = metas[position]
    if (isKept(item)) {
      const needed = before[item.from]
      if (needed != null && isSeam(items, position)) {
        // a mark that only said "the song starts like this", or that changes nothing any more
        const wasChange = item.from === 0 || source[item.from].bpm !== before[item.from - 1]
        if (running !== needed) meta.bpm = needed
        else if (wasChange) delete meta.bpm
      }
    } else if (position === 0 && meta.bpm == null) {
      const next = items.find(isKept)
      const bpm = before[next?.from ?? 0]
      if (bpm != null) meta.bpm = bpm
    } else if (meta.bpm === running) {
      delete meta.bpm
    }
    running = meta.bpm ?? running
  })
}

const signature = (meta: MeasureMetaInfo) => `${meta.numerator}/${meta.denominator}`

function placeTimeSignatures(
  source: readonly MeasureMetaInfo[],
  items: readonly BarItem[],
  metas: MeasureMetaInfo[],
) {
  items.forEach((item, position) => {
    if (!isSeam(items, position)) return
    const meta = metas[position]
    const changes = position === 0 || signature(metas[position - 1]) !== signature(meta)
    // a sign someone wrote although nothing changes there stays
    const repeated =
      isKept(item) &&
      item.from > 0 &&
      source[item.from].timeMeterPresent &&
      signature(source[item.from - 1]) === signature(source[item.from])
    meta.timeMeterPresent = changes || repeated
  })
}

/** Written where the chord line goes silent: the previous chord would carry on otherwise. */
export const NO_CHORD = 'N.C.'

function lastChord(chords: readonly ChordLineEntry[] | undefined): string | undefined {
  return chords?.[chords.length - 1]?.name
}

function placeChords(
  source: readonly MeasureMetaInfo[],
  items: readonly BarItem[],
  metas: MeasureMetaInfo[],
) {
  if (!metas.some((meta) => meta.chords?.length)) return
  const atEnd = inEffect<string>(source.length, (bar) => lastChord(source[bar].chords), NO_CHORD)
  let running = NO_CHORD
  items.forEach((item, position) => {
    const meta = metas[position]
    if (isKept(item) && isSeam(items, position) && meta.chords?.[0]?.tick !== 0) {
      const needed = item.from > 0 ? atEnd[item.from - 1] : NO_CHORD
      if (needed !== running) meta.chords = [{ tick: 0, name: needed }, ...(meta.chords ?? [])]
    }
    running = lastChord(meta.chords) ?? running
  })
}

/** Names of the bars before the first marker once they aren't the song's start any more. */
const LEAD_IN = { text: 'Intro', color: { red: 255, green: 0, blue: 0 } }

/** Without a marker of its own the lead-in would become part of the section it lands behind. */
function markLeadIn(source: readonly MeasureMetaInfo[], items: readonly BarItem[], metas: MeasureMetaInfo[]) {
  const firstMarker = source.findIndex((meta) => meta.marker != null)
  if (firstMarker <= 0) return
  items.forEach((item, position) => {
    if (isKept(item) && item.from < firstMarker && position > 0 && isSeam(items, position)) {
      const previous = items[position - 1]
      const inLeadIn = isKept(previous) && previous.from < firstMarker && !previous.copy && !item.copy
      if (!inLeadIn && metas[position].marker == null) metas[position].marker = cloneData(LEAD_IN)
    }
  })
}

/** The bar settings in the new order; unchanged bars keep their object. */
export function arrangeMetas(
  source: readonly MeasureMetaInfo[],
  items: readonly BarItem[],
): { metas: MeasureMetaInfo[]; tornRepeats: number } {
  const metas = items.map((item) => cloneData(isKept(item) ? source[item.from] : item.meta))
  items.forEach((item, position) => {
    const meta = metas[position]
    for (const automation of meta.automations ?? [])
      automation.blockId += position - (isKept(item) ? item.from : 0)
    if (isKept(item) && item.copy) {
      delete meta.directionTargets
      delete meta.directionJumps
    }
  })
  const tornRepeats = placeRepeats(source, items, metas)
  placeTempo(source, items, metas)
  placeTimeSignatures(source, items, metas)
  placeChords(source, items, metas)
  markLeadIn(source, items, metas)
  return {
    metas: metas.map((meta, position) => {
      const item = items[position]
      if (!isKept(item) || item.copy) return meta
      return JSON.stringify(meta) === JSON.stringify(source[item.from]) ? source[item.from] : meta
    }),
    tornRepeats,
  }
}

// --- Clefs -------------------------------------------------------------------------------

/** A track's clef changes in the new order; `standard` is the clef without any change. */
export function arrangeClefs(
  clefs: Record<number, Clef> | undefined,
  items: readonly BarItem[],
  standard: Clef,
): Record<number, Clef> | undefined {
  if (clefs == null) return undefined
  const bars = items.reduce((most, item) => (isKept(item) ? Math.max(most, item.from + 1) : most), 0)
  const before = inEffect<Clef>(bars, (bar) => (isClef(clefs[bar]) ? clefs[bar] : undefined), standard)
  const arranged: Record<number, Clef> = {}
  let running = standard
  items.forEach((item, position) => {
    if (!isKept(item)) return
    if (before[item.from] !== running) arranged[position] = before[item.from]
    running = before[item.from]
  })
  return arranged
}

// --- Notes -------------------------------------------------------------------------------

/**
 * A track's bars in the new order. Bars whose ties needed changing are copies, the others
 * are the objects given (so undo can put the old list back). `rest` makes an empty bar.
 */
export function arrangeTrack(
  bars: readonly Beat[][][],
  items: readonly BarItem[],
  trackId: number,
  rest: (meta: MeasureMetaInfo) => Beat[][],
): Beat[][][] {
  const arranged: Beat[][][] = []
  let runStart = 0
  items.forEach((item, position) => {
    const seam = isSeam(items, position)
    if (seam) runStart = position
    const original = isKept(item) ? bars[item.from] : (item.tracks[trackId] ?? rest(item.meta))
    let bar = isKept(item) && !item.copy ? original : cloneData(original)
    const owned = () => (bar === original ? (bar = cloneData(original)) : bar)
    // new bars name their ties relative to the first of them
    const shift = isKept(item) ? position - item.from : newRunStart(items, position)
    original.forEach((beats, voiceId) =>
      beats?.forEach((beat, beatId) =>
        beat?.notes?.forEach((note, string) => {
          if (!note?.tied) return
          const { blockId } = note.tiedTo ?? { blockId: -1 }
          const overSeam = beatId === 0 && (seam || position === 0)
          if (!overSeam) {
            if (blockId < 0) return
            const target =
              blockId + shift >= tieRunStart(items, position, runStart)
                ? { blockId: blockId + shift, beatId: note.tiedTo.beatId }
                : directOrigin(arranged, position, voiceId, beatId)
            if (target.blockId !== blockId || target.beatId !== note.tiedTo.beatId)
              owned()[voiceId][beatId].notes[string]!.tiedTo = target
            return
          }
          const previous = arranged[position - 1]?.[voiceId]
          const before = previous?.[previous.length - 1]?.notes?.[string]
          const changed = owned()[voiceId][beatId].notes[string]!
          if (before != null && before.fret === note.fret && !before.dead) {
            changed.tiedTo = { blockId: position - 1, beatId: previous.length - 1 }
          } else {
            // as on import: a tie that continues nothing is a note of its own
            changed.tied = false
            changed.tiedTo = { blockId: -1, beatId: -1 }
          }
        }),
      ),
    )
    arranged.push(bar)
  })
  return arranged
}

/** The first of the new bars `position` stands among. */
function newRunStart(items: readonly BarItem[], position: number): number {
  let start = position
  while (start > 0 && !isKept(items[start - 1])) start -= 1
  return start
}

/** How far back a tie may reach without crossing a seam. */
function tieRunStart(items: readonly BarItem[], position: number, runStart: number): number {
  return isKept(items[position]) ? runStart : newRunStart(items, position)
}

function directOrigin(arranged: readonly Beat[][][], position: number, voiceId: number, beatId: number) {
  if (beatId > 0) return { blockId: position, beatId: beatId - 1 }
  return { blockId: position - 1, beatId: arranged[position - 1][voiceId].length - 1 }
}
