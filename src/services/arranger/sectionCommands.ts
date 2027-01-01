import { toRaw } from 'vue'
import Song, { type Beat, type MeasureMetaInfo } from '../../stores/song'
import { songState } from '../../stores/songState'
import { selectionState } from '../../stores/selectionState'
import { announce } from '../../stores/announcerState'
import { showNotification } from '../../stores/notificationState'
import { notesOnDrumLines } from '../../utils/drumMap'
import Duration from '../../utils/duration'
import { isDrumTrack } from '../drumMixer'
import { cloneData, recordBarEdit, undoHistory } from '../editor/editCommands'
import { redrawTrack } from '../editor/layoutInvalidation'
import { requestBlocksRender } from '../editor/renderCommands'
import { arrangeMetas, arrangeTrack, type BarItem, type NewBar } from './barOrder'
import { keptBars, rearrangeBars, restBar } from './rearrangeCommand'
import type { SongForm } from './songForms'
import { songSections, type SongSection } from './songSections'

/**
 * Section edits (Big win 53): every command works on all tracks and voices and is one undo
 * step. Bars are 0-based; a range is `[first, end)`; a place to put bars is the bar they go
 * in front of (the song's length = at the end).
 */

const MARKER_COLOR = { red: 255, green: 0, blue: 0 }

const barsText = (count: number) => (count === 1 ? '1 bar' : `${count} bars`)

/** What a section is called in messages and menus. */
export function sectionName(section: Pick<SongSection, 'text' | 'leadIn'>): string {
  return section.text.trim() || (section.leadIn ? 'Start' : 'Untitled')
}

export function currentSections(): SongSection[] {
  return songSections(Song.measureMeta)
}

/** The section a bar is in. */
export function sectionOfBar(bar: number): SongSection | null {
  return currentSections().find((section) => bar >= section.startBlock && bar < section.endBlock) ?? null
}

function validRange(first: number, end: number): boolean {
  return first >= 0 && end > first && end <= Song.measureMeta.length
}

/** Moves bars to another place; `to` counts in the song as it is now. */
export function moveBars(first: number, end: number, to: number, label = 'Move bars'): boolean {
  if (!validRange(first, end) || to < 0 || to > Song.measureMeta.length) return false
  if (to >= first && to <= end) return false
  const moved = keptBars(first, end).map((item) => ({ ...item, moved: true }))
  const others = keptBars().filter(({ from }) => from < first || from >= end)
  const at = to <= first ? to : to - (end - first)
  return rearrangeBars(label, [...others.slice(0, at), ...moved, ...others.slice(at)])
}

/** Puts a copy of the bars in front of bar `to` (default: right behind them). */
export function duplicateBars(first: number, end: number, to = end, label = 'Duplicate bars'): boolean {
  if (!validRange(first, end) || to < 0 || to > Song.measureMeta.length) return false
  const copies = keptBars(first, end).map((item) => ({ ...item, copy: true }))
  return rearrangeBars(label, [...keptBars(0, to), ...copies, ...keptBars(to)])
}

/** Deletes bars with everything in them. A song keeps at least one bar, emptied. */
export function deleteBars(first: number, end: number, label = 'Delete bars'): boolean {
  if (!validRange(first, end)) return false
  const left: BarItem[] = [...keptBars(0, first), ...keptBars(end)]
  if (left.length === 0) left.push(newBar(Song.measureMeta[0]))
  return rearrangeBars(label, left)
}

/** An empty bar in the time and key signature of `like`. */
function newBar(like: MeasureMetaInfo, extra: Partial<MeasureMetaInfo> = {}): NewBar {
  return {
    meta: {
      ...Song.defaultMeasureMeta(),
      numerator: like.numerator,
      denominator: like.denominator,
      keySignature: like.keySignature,
      ...(like.keyMinor != null ? { keyMinor: like.keyMinor } : {}),
      ...extra,
    },
    tracks: [],
  }
}

function newSection(
  name: string,
  count: number,
  like: MeasureMetaInfo,
  chords?: readonly string[],
): NewBar[] {
  return Array.from({ length: count }, (_, i) => {
    const chord = chords?.[i]
    return newBar(like, {
      ...(i === 0 ? { marker: { text: name, color: { ...MARKER_COLOR } } } : {}),
      ...(chord ? { chords: [{ tick: 0, name: chord }] } : {}),
    })
  })
}

/** Inserts an empty section in front of bar `at`. */
export function insertSection(at: number, name: string, count: number): boolean {
  const total = Song.measureMeta.length
  if (at < 0 || at > total || count < 1) return false
  const like = Song.measureMeta[Math.min(at, total - 1)]
  const items = [...keptBars(0, at), ...newSection(name, Math.min(count, 64), like), ...keptBars(at)]
  const done = rearrangeBars('Insert section', items)
  if (done) announce(`Inserted ${name}, ${barsText(count)}, at bar ${at + 1}`)
  return done
}

// --- Sections by their first bar -----------------------------------------------------------

function sectionFrom(startBlock: number): SongSection | null {
  return currentSections().find((section) => section.startBlock === startBlock) ?? null
}

export function duplicateSection(startBlock: number, to?: number): boolean {
  const section = sectionFrom(startBlock)
  if (section == null) return false
  const done = duplicateBars(section.startBlock, section.endBlock, to, `Duplicate ${sectionName(section)}`)
  if (done) announce(`Duplicated ${sectionName(section)}`)
  return done
}

/** Moves a section in front of bar `to`. */
export function moveSection(startBlock: number, to: number): boolean {
  const section = sectionFrom(startBlock)
  if (section == null) return false
  const done = moveBars(section.startBlock, section.endBlock, to, `Move ${sectionName(section)}`)
  if (done) announce(`Moved ${sectionName(section)}`)
  return done
}

/** Swaps a section with the one before (-1) or after it (1). Returns its new first bar, or null. */
export function moveSectionBy(startBlock: number, step: -1 | 1): number | null {
  const sections = currentSections()
  const index = sections.findIndex((section) => section.startBlock === startBlock)
  const other = sections[index + step]
  if (index < 0 || other == null) return null
  const to = step < 0 ? other.startBlock : other.endBlock
  if (!moveSection(startBlock, to)) return null
  return step < 0 ? other.startBlock : startBlock + (other.endBlock - other.startBlock)
}

export function deleteSection(startBlock: number): boolean {
  const section = sectionFrom(startBlock)
  if (section == null) return false
  const name = sectionName(section)
  const done = deleteBars(section.startBlock, section.endBlock, `Delete ${name}`)
  if (!done) return false
  const edit = undoHistory.peek()
  showNotification(`Deleted ${name} (${barsText(section.endBlock - section.startBlock)})`, 'info', {
    label: 'Undo',
    run: () => {
      if (undoHistory.peek() === edit) undoHistory.undo()
    },
  })
  return true
}

/** Names a section; the bars before the first marker get one. */
export function renameSection(startBlock: number, text: string): void {
  const name = text.trim()
  const trackId = Song.currentTrackId
  recordBarEdit('Rename section', { trackId, blockIds: [startBlock] }, () => {
    const meta = Song.measureMeta[startBlock]
    if (name === '' || meta.marker?.text === name) return false
    meta.marker = { text: name, color: { ...(toRaw(meta.marker)?.color ?? MARKER_COLOR) } }
    requestBlocksRender(trackId, [startBlock])
    return true
  })
}

/** Starts a new section at a bar (the bars from there to the next marker). */
export function splitSection(bar: number, name: string): void {
  if (Song.measureMeta[bar] != null) renameSection(bar, name)
}

/** Longer: empty bars at its end. Shorter: its last bars go. At least one bar stays. */
export function resizeSection(startBlock: number, length: number): boolean {
  const section = sectionFrom(startBlock)
  if (section == null) return false
  const wanted = Math.max(1, Math.min(256, Math.round(length)))
  const { endBlock } = section
  const change = wanted - (endBlock - startBlock)
  if (change === 0) return false
  const name = sectionName(section)
  const label = `${change > 0 ? 'Lengthen' : 'Shorten'} ${name}`
  let done: boolean
  if (change < 0) done = deleteBars(endBlock + change, endBlock, label)
  else {
    const like = Song.measureMeta[endBlock - 1]
    const added = Array.from({ length: change }, () => ({ ...newBar(like), joinsRepeat: true }))
    done = rearrangeBars(label, [...keptBars(0, endBlock), ...added, ...keptBars(endBlock)])
  }
  if (done) announce(`${name}: ${barsText(wanted)}`)
  return done
}

// --- Song forms ----------------------------------------------------------------------------

function songIsEmpty(): boolean {
  return toRaw(toRaw(songState).measures).every((bars) =>
    bars.every((voices) =>
      voices.every((beats) => beats.every((beat) => !beat.notes?.some((note) => note != null))),
    ),
  )
}

/** Lays out a form's sections: instead of the bars of a song without notes, else behind the song. */
export function addSongForm(form: SongForm, chordsOf?: (degrees: readonly string[]) => string[]): boolean {
  const empty = songIsEmpty()
  const like = Song.measureMeta[empty ? 0 : Song.measureMeta.length - 1]
  const sections = form.sections.flatMap(({ name, bars, degrees }) =>
    newSection(name, bars, like, degrees && chordsOf?.(degrees)),
  )
  const bpm = Song.measureMeta[0]?.bpm
  if (empty && bpm != null) sections[0].meta.bpm = bpm
  const done = rearrangeBars(`Song form: ${form.name}`, empty ? sections : [...keptBars(), ...sections])
  if (done) announce(`${form.name}: ${form.sections.length} sections, ${barsText(sections.length)}`)
  return done
}

// --- Copying bars of several tracks ----------------------------------------------------------

interface CopiedTrack {
  drums: boolean
  numStrings: number
  bars: Beat[][][]
}

interface CopiedBars {
  metas: MeasureMetaInfo[]
  /** by track; null where the track wasn't copied */
  tracks: (CopiedTrack | null)[]
  /** every track of the song was copied, so what belongs to the song goes along */
  whole: boolean
}

let copied: CopiedBars | null = null

export const copiedBarCount = (): number => copied?.metas.length ?? 0

/** Copies bars of all tracks, or of the given ones. A snapshot: later edits don't change it. */
export function copyBars(first: number, end: number, trackIds?: readonly number[]): boolean {
  if (!validRange(first, end)) return false
  const items = keptBars(first, end).map((item) => ({ ...item, copy: true }))
  const song = toRaw(songState)
  copied = {
    metas: cloneData(arrangeMetas(toRaw(song.measureMeta), items).metas),
    tracks: toRaw(song.measures).map((bars, trackId) =>
      trackIds != null && !trackIds.includes(trackId)
        ? null
        : {
            drums: isDrumTrack(trackId),
            numStrings: Song.tracks[trackId].numStrings,
            bars: arrangeTrack(toRaw(bars), items, trackId, restBar),
          },
    ),
    whole: trackIds == null,
  }
  announce(`Copied ${barsText(end - first)}`)
  return true
}

/** The copied bars of a track, as the track with that number can take them; undefined when it can't. */
function barsForTrack(source: CopiedBars, trackId: number): Beat[][][] | undefined {
  const from = source.tracks[trackId]
  const track = Song.tracks[trackId]
  if (from == null || track == null || from.drums !== isDrumTrack(trackId)) return undefined
  const bars = cloneData(from.bars)
  if (from.drums) {
    const lines = track.drumMap
    if (lines != null)
      for (const beat of bars.flat(2))
        if (beat.notes?.length) beat.notes = notesOnDrumLines(beat.notes, lines)
    return bars
  }
  return from.numStrings === track.numStrings ? bars : undefined
}

/** Inserts the copied bars in front of bar `at`, on every track. */
export function pasteBarsBefore(at: number): boolean {
  if (copied == null || at < 0 || at > Song.measureMeta.length) return false
  const source = copied
  const tracks = Song.tracks.map((_, trackId) => barsForTrack(source, trackId))
  const items = source.metas.map((meta, i) => ({
    meta: cloneData(meta),
    tracks: tracks.map((bars) => bars?.[i]),
  }))
  const done = rearrangeBars('Paste bars', [...keptBars(0, at), ...items, ...keptBars(at)])
  if (done) announce(`Pasted ${barsText(items.length)} at bar ${at + 1}`)
  return done
}

/** Replaces the notes from bar `at` on by the copied ones; bar settings and repeats stay. */
export function pasteBarsOver(at: number): boolean {
  if (copied == null || Song.measureMeta[at] == null) return false
  const source = copied
  const count = Math.min(source.metas.length, Song.measureMeta.length - at)
  const ticks = (meta: MeasureMetaInfo) => Duration.getDurationOfBar(meta)
  for (let i = 0; i < count; i += 1) {
    if (ticks(source.metas[i]) !== ticks(Song.measureMeta[at + i])) {
      showNotification('The copied bars have another time signature. Insert them instead.', 'error')
      return false
    }
  }
  const blockIds = Array.from({ length: count }, (_, i) => at + i)
  const command = recordBarEdit(
    'Paste over bars',
    { trackId: Song.currentTrackId, blockIds, allTracks: true },
    () => {
      Song.tracks.forEach((_, trackId) => {
        const bars = barsForTrack(source, trackId)
        bars?.slice(0, count).forEach((voices, i) => {
          for (const note of voices.flat().flatMap((beat) => beat.notes ?? []))
            if (note?.tied && note.tiedTo.blockId >= 0) note.tiedTo.blockId += at
          Song.measures[trackId][at + i] = voices
        })
      })
      if (!source.whole || !source.metas.some((meta) => meta.chords?.length)) return
      for (const [i, blockId] of blockIds.entries()) {
        const meta = Song.measureMeta[blockId]
        if (source.metas[i].chords) meta.chords = cloneData(source.metas[i].chords)
        else delete meta.chords
      }
    },
  )
  if (command == null) return false
  selectionState.cursor.beatId = 0
  redrawTrack(Song.currentTrackId, Song.currentVoiceId)
  announce(`Pasted over ${barsText(count)} from bar ${at + 1}`)
  return true
}
