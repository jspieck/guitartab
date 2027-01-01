import { toRaw } from 'vue'
import Song, { type Beat, type MeasureMetaInfo, type Track } from '../../stores/song'
import { songState } from '../../stores/songState'
import Settings from '../../stores/settingsState'
import { selectionState, type RangeEndpoint } from '../../stores/selectionState'
import { sectionPracticeState } from '../../stores/sectionPracticeState'
import { clearSequencerRange, sequencerState, setSequencerRange } from '../../stores/sequencerState'
import { showNotification } from '../../stores/notificationState'
import { recordingLink } from '../../stores/recordingState'
import { tabLayout } from '../../stores/tabLayoutState'
import { defaultClef, type Clef } from '../../utils/clefs'
import { setMutedBars } from '../../utils/mutedBars'
import playback from '../playback'
import { cloneData, executeCommand, undoHistory, type EditCommand } from '../editor/editCommands'
import { editsBlocked } from '../../stores/readOnlyState'
import { addMeasureSlot } from '../editor/measureStructureCommands'
import { redrawTrack } from '../editor/layoutInvalidation'
import { requestFullRender } from '../editor/renderCommands'
import {
  applyRangeAsLoop,
  clearRange,
  currentLoopInterval,
  extendRange,
  startRange,
} from '../editor/rangeSelection'
import Duration from '../../utils/duration'
import {
  arrangeClefs,
  arrangeMetas,
  arrangeMutedBars,
  arrangeTrack,
  type BarItem,
  type KeptBar,
} from './barOrder'

/**
 * The one command behind every section edit (Big win 53): replaces the song's list of bars
 * by another one (`barOrder.ts`), on every track and voice. Undo puts the bars back where they
 * were, with their old content where the new order had changed it (ties, tempo …). The cursor, the range, the loop, a running playback and the
 * per-section practice speeds follow their bars.
 */

interface SongBars {
  metas: MeasureMetaInfo[]
  /** per track */
  tracks: Beat[][][][]
  clefs: (Track['clefs'] | undefined)[]
  mutes: Track['mutedBars'][]
  rates: Record<string, number>
}

/** Where each bar of the old list is in the new one; null for a bar that is gone. */
type BarMap = (bar: number) => number | null

function currentBars(): SongBars {
  return {
    metas: [...toRaw(toRaw(songState).measureMeta)].map((meta) => toRaw(meta)),
    tracks: toRaw(toRaw(songState).measures).map((bars) => [...toRaw(bars)].map((bar) => toRaw(bar))),
    clefs: Song.tracks.map((track) => cloneData(track.clefs)),
    mutes: Song.tracks.map((track) => cloneData(track.mutedBars)),
    rates: { ...sectionPracticeState.rates },
  }
}

/** An empty bar: a rest as long as the bar in every voice. */
export function restBar(meta: MeasureMetaInfo): Beat[][] {
  return Array.from({ length: Song.numVoices }, () => {
    const beats: Beat[] = []
    let left = Duration.getDurationOfBar(meta)
    while (left >= 0.5) {
      const ticks = Duration.greatestNoteValueIn(left)
      const beat = Song.defaultMeasure()
      beat.duration = `${Duration.typeToString(ticks)}r` as Beat['duration']
      beats.push(beat)
      left -= ticks
    }
    return beats
  })
}

function arrangedBars(before: SongBars, items: readonly BarItem[]): { bars: SongBars; tornRepeats: number } {
  const { metas, tornRepeats } = arrangeMetas(before.metas, items)
  const moves = barMap(items)
  const rates: Record<string, number> = {}
  for (const [bar, rate] of Object.entries(before.rates)) {
    const to = moves(Number(bar))
    if (to != null) rates[String(to)] = rate
  }
  return {
    bars: {
      metas,
      tracks: before.tracks.map((bars, trackId) => arrangeTrack(bars, items, trackId, restBar)),
      clefs: before.clefs.map((clefs, trackId) => {
        const standard = defaultClef(Song.tracks[trackId], false)
        return arrangeClefs(clefs, items, standard as Clef)
      }),
      mutes: before.mutes.map((muted) => arrangeMutedBars(muted, items)),
      rates,
    },
    tornRepeats,
  }
}

function barMap(items: readonly BarItem[]): BarMap {
  const to = new Map<number, number>()
  items.forEach((item, position) => {
    if ('from' in item && !item.copy) to.set(item.from, position)
  })
  return (bar) => to.get(bar) ?? null
}

/** The way back: a copy or a new bar has no place in the old song. */
function reverseMap(items: readonly BarItem[]): BarMap {
  return (position) => {
    const item = items[position]
    return item != null && 'from' in item && !item.copy ? item.from : null
  }
}

/** The same rearrangement for a track the command doesn't know (added later, outside the undo history). */
function reorderUnknown(bars: readonly Beat[][][], metas: readonly MeasureMetaInfo[], source: BarMap) {
  return metas.map((meta, position) => {
    const from = source(position)
    return (from == null ? null : toRaw(bars[from])) ?? restBar(meta)
  })
}

interface Selection {
  start: RangeEndpoint | null
  end: RangeEndpoint | null
  looping: boolean
  sequencerRange: boolean
}

function currentSelection(): Selection {
  return {
    start: selectionState.rangeStart && { ...selectionState.rangeStart },
    end: selectionState.rangeEnd && { ...selectionState.rangeEnd },
    looping: currentLoopInterval() != null,
    sequencerRange: sequencerState.rangeStart >= 0,
  }
}

/** Range and loop go along when their bars stay together, and end otherwise. */
function moveSelection({ start, end, looping, sequencerRange }: Selection, moves: BarMap): void {
  if (start == null) return
  const last = end ?? start
  const [first, final] = [Math.min(start.blockId, last.blockId), Math.max(start.blockId, last.blockId)]
  const to = moves(first)
  let together = to != null
  for (let bar = first; together && bar <= final; bar += 1) together = moves(bar) === to! + bar - first
  const delta = (to ?? 0) - first
  if (together && delta === 0) return
  clearRange()
  if (!together) return
  startRange(start.trackId, start.blockId + delta, start.voiceId, start.beatId)
  if (end == null) return
  extendRange(end.trackId, end.blockId + delta, end.voiceId, end.beatId)
  if (looping) applyRangeAsLoop()
  if (sequencerRange) setSequencerRange(first + delta, final + delta)
  else clearSequencerRange()
}

/** The nearest bar that still exists, for a cursor or playhead whose bar is gone. */
function nearest(bar: number, moves: BarMap, oldCount: number): number {
  for (let next = bar; next < oldCount; next += 1) {
    const to = moves(next)
    if (to != null) return to
  }
  return Song.measureMeta.length - 1
}

function install(target: SongBars, moves: BarMap, source: BarMap): void {
  const playing = Settings.songPlaying ? Math.max(0, playback.songPosition().blockId) : null
  if (playing != null) playback.stop()
  const selection = currentSelection()
  const oldCount = Song.measureMeta.length
  const count = target.metas.length

  Song.measures.forEach((bars, trackId) => {
    const arranged = target.tracks[trackId] ?? reorderUnknown(toRaw(bars), target.metas, source)
    bars.splice(0, bars.length, ...arranged)
    Song.measureMoveHelper[trackId] = target.metas.map(() => [])
    tabLayout.measureOffset[trackId] = []
    for (let bar = 0; bar < count; bar += 1)
      for (let voiceId = 0; voiceId < Song.numVoices; voiceId += 1) addMeasureSlot(trackId, bar, voiceId)
  })
  Song.measureMeta.splice(0, oldCount, ...target.metas)
  Song.numMeasures = count
  target.clefs.forEach((clefs, trackId) => {
    const track = Song.tracks[trackId]
    if (track == null) return
    if (clefs == null) delete track.clefs
    else track.clefs = cloneData(clefs)
    setMutedBars(track, target.mutes[trackId] ?? [])
  })
  sectionPracticeState.rates = { ...target.rates }

  const { cursor } = selectionState
  const cursorBar = moves(cursor.blockId)
  if (cursorBar == null)
    Object.assign(cursor, { blockId: nearest(cursor.blockId, moves, oldCount), beatId: 0 })
  else cursor.blockId = cursorBar
  moveSelection(selection, moves)
  if (playing != null) {
    playback.setPlayPosition(Song.currentTrackId, nearest(playing, moves, oldCount), Song.currentVoiceId, 0)
    playback.start()
  } else if (playback.playPosition?.block >= count) {
    playback.setPlayPosition(Song.currentTrackId, cursor.blockId, Song.currentVoiceId, 0)
  }
}

/** What the user should hear about: a repeat taken off, a linked recording that no longer fits. */
function report(label: string, tornRepeats: number): void {
  const notes: string[] = []
  if (tornRepeats > 0) notes.push('A repeat was split: bars that no longer belong to it play once.')
  if (recordingLink.current != null)
    notes.push('The linked recording still has the old order: check its bar lines or switch it off.')
  if (notes.length === 0) return
  const edit = undoHistory.peek()
  showNotification(`${label}. ${notes.join(' ')}`, 'info', {
    label: 'Undo',
    run: () => {
      if (undoHistory.peek() === edit) undoHistory.undo()
    },
  })
}

/** Gives the song this list of bars, as one undo step. False when nothing would change. */
export function rearrangeBars(label: string, items: readonly BarItem[]): boolean {
  if (items.length === 0 || editsBlocked()) return false
  const unchanged =
    items.length === Song.measureMeta.length &&
    items.every((item, position) => 'from' in item && !item.copy && item.from === position)
  if (unchanged) return false

  const forward = barMap(items)
  const back = reverseMap(items)
  // Taken anew by every apply: undoing and redoing other commands can put new objects in the
  // place of a bar (inserted bars are made again), so the lists of an earlier run are stale.
  let before = currentBars()
  let after = before
  let tornRepeats = 0
  const command: EditCommand = {
    label,
    apply() {
      before = currentBars()
      ;({ bars: after, tornRepeats } = arrangedBars(before, items))
      install(after, forward, back)
    },
    invert() {
      const now = currentBars()
      // bars the new order left as they were: the ones in the song now are the current ones
      const restore = <T>(old: readonly T[], arranged: readonly T[], current: readonly T[]): T[] =>
        old.map((bar, position) => {
          const at = forward(position)
          return at != null && arranged[at] === bar ? current[at] : bar
        })
      const restored: SongBars = {
        metas: restore(before.metas, after.metas, now.metas),
        tracks: before.tracks.map((bars, trackId) =>
          restore(bars, after.tracks[trackId], now.tracks[trackId]),
        ),
        clefs: before.clefs,
        mutes: before.mutes,
        rates: before.rates,
      }
      install(restored, back, forward)
    },
    afterChange: () => {
      redrawTrack(Song.currentTrackId, Song.currentVoiceId)
      requestFullRender()
    },
    adaptToTrackRemove(trackId) {
      for (const state of [before, after]) {
        if (trackId >= state.tracks.length) continue
        state.tracks.splice(trackId, 1)
        state.clefs.splice(trackId, 1)
        state.mutes.splice(trackId, 1)
      }
      for (const item of items) if (!('from' in item)) item.tracks.splice(trackId, 1)
      return true
    },
  }
  executeCommand(command)
  report(label, tornRepeats)
  return true
}

/** Every bar as it is, for building a new list. */
export function keptBars(first = 0, end = Song.measureMeta.length): KeptBar[] {
  return Array.from({ length: Math.max(0, end - first) }, (_, i) => ({ from: first + i }))
}
