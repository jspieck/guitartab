import { toRaw } from 'vue'
import { meterName } from '../../data/grooves/format'
import { type DrumSource, type FillOptions, planDrums, type SongBar } from '../../data/grooves/plan'
import { track } from '../../data/songBuilder'
import { selectionState } from '../../stores/selectionState'
import Song, { type Beat } from '../../stores/song'
import { splitIntoNoteValues } from '../../utils/drumGrid'
import { completeDrumMap, DEFAULT_DRUM_MAP } from '../../utils/drumMap'
import { markerSections } from '../../utils/markerSections'
import Duration from '../../utils/duration'
import { isDrumTrack } from '../drumMixer'
import { writeDrumBar } from '../editor/drumGridEditing'
import { setDrumMap } from '../editor/drumTracks'
import { editTransaction, executeCommand, recordBarEdit } from '../editor/editCommands'
import { orderedRange } from '../editor/rangeSelection'
import { addTracksCommand } from '../trackInsertion'

/**
 * Filling bars of the song with a groove (Big win 52): which bars, what the plan needs to know
 * about them, and the edit itself, one undo step.
 */

export type FillTarget = 'selection' | 'section' | 'song'

export interface BarRange {
  first: number
  last: number
}

/** The selected bars, or the cursor's bar without a selection. */
function selectedBars(): BarRange {
  const range = orderedRange()
  if (range != null) return { first: range[0].blockId, last: range[1].blockId }
  const bar = Math.min(selectionState.cursor.blockId, Song.measureMeta.length - 1)
  return { first: bar, last: bar }
}

/** The marker section the cursor is in (before the first marker: the bars up to it); null without markers. */
function sectionBars(): (BarRange & { text: string }) | null {
  const sections = markerSections(Song.measureMeta)
  if (sections.length === 0) return null
  const at = selectedBars().first
  const section = sections.find(({ startBlock, endBlock }) => at >= startBlock && at < endBlock)
  if (section) return { first: section.startBlock, last: section.endBlock - 1, text: section.text }
  return { first: 0, last: sections[0].startBlock - 1, text: 'Start' }
}

/** The bars a target means right now; null when there is no such thing (no markers). */
export function targetBars(target: FillTarget): BarRange | null {
  if (target === 'song') return { first: 0, last: Song.measureMeta.length - 1 }
  return target === 'section' ? sectionBars() : selectedBars()
}

/** The name of the section the cursor is in. */
export function sectionName(): string | null {
  return sectionBars()?.text ?? null
}

/** The drum track grooves go to: the shown one if it is a drum track, else the song's first; -1: none. */
export function grooveTrack(): number {
  if (isDrumTrack(Song.currentTrackId)) return Song.currentTrackId
  return Song.tracks.findIndex((_, trackId) => isDrumTrack(trackId))
}

/** The bars as the plan wants them: time signature, section starts, tempo. */
export function songBars({ first, last }: BarRange): SongBar[] {
  const metas = toRaw(Song.measureMeta)
  let bpm = Song.bpm
  return metas.slice(0, last + 1).flatMap((meta, blockId) => {
    bpm = meta.bpm ?? bpm
    return blockId < first ? [] : [{ meter: meterName(meta), sectionStart: meta.marker != null, bpm }]
  })
}

export interface FillResult {
  trackId: number
  addedTrack: boolean
  filled: number
  /** Bars left as they were: nothing to play in their time signature. */
  skipped: number[]
}

/**
 * Writes the drums of a source into bars of the drum track (a new one when the song has none),
 * replacing what is there. One undo step. Null when nothing could be written.
 */
export function fillDrums(
  source: DrumSource,
  range: BarRange,
  options: FillOptions,
  label = 'Groove',
): FillResult | null {
  const plan = planDrums(source, songBars(range), options)
  const planned = plan.flatMap((bar, i) => (bar ? [{ blockId: range.first + i, bar }] : []))
  if (planned.length === 0) return null
  const found = grooveTrack()
  const trackId = found >= 0 ? found : Song.tracks.length
  const drums = new Set(planned.flatMap(({ bar }) => bar.flatMap((hits) => [...hits.keys()])))
  const command = editTransaction(label, () => {
    if (found < 0) executeCommand(drumTrackCommand(trackId))
    const map = toRaw(Song.tracks[trackId].drumMap) ?? [...DEFAULT_DRUM_MAP]
    const complete = completeDrumMap(map, drums)
    if (complete.length > map.length) setDrumMap(trackId, complete)
    recordBarEdit(label, { trackId, blockIds: planned.map(({ blockId }) => blockId) }, () => {
      for (const { blockId, bar } of planned) {
        const voices = Song.measures[trackId][blockId]
        const barTicks = Duration.getDurationOfBar(Song.measureMeta[blockId])
        const stepTicks = barTicks / bar.length
        // from scratch: no text or dynamics left over from the beats that were here
        voices[0].length = 0
        writeDrumBar({ trackId, blockId, voiceId: 0 }, bar, stepTicks)
        for (const voice of voices.slice(1)) voice.splice(0, voice.length, ...restBar(barTicks))
      }
    })
  })
  if (command == null) return null
  const skipped = plan.flatMap((bar, i) => (bar ? [] : [range.first + i]))
  return { trackId, addedTrack: found < 0, filled: planned.length, skipped }
}

/** A new drum track of rests after the last track. */
function drumTrackCommand(firstTrack: number) {
  const strings = new Array<number>(DEFAULT_DRUM_MAP.length).fill(0)
  const drums = track('Drums', strings, 0, 9, { red: 120, green: 120, blue: 120 })
  const measures = toRaw(Song.measureMeta).map((meta) => {
    const ticks = Duration.getDurationOfBar(meta)
    return Array.from({ length: Song.numVoices }, () => restBar(ticks))
  })
  return addTracksCommand(
    'Add drum track',
    { tracks: [drums], measures: [measures], chords: [new Map()] },
    firstTrack,
  )
}

function restBar(ticks: number): Beat[] {
  const rest = () => Song.defaultMeasure()
  return splitIntoNoteValues(ticks).map(({ duration, dotted }) => ({
    ...rest(),
    duration: `${duration}r`,
    dotted,
    notes: [],
  }))
}
