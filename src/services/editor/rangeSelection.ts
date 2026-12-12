import Song, { type Beat, type BeatRef, type Interval, type Note } from '../../stores/song'
import playback from '../playback'
import Settings from '../../stores/settingsState'
import { clearSequencerRange } from '../../stores/sequencerState'
import { syncPlaybackLoopFromInterval } from '../../stores/playbackLoopState'
import { selectionState, type RangeEndpoint } from '../../stores/selectionState'
import Duration from '../../utils/duration'
import { buildLoopIntervalFromOverlays } from '../playbackLoopController'

/**
 * The range selection (its two ends live in `selectionState`) and the loop
 * interval made from it: a finished range drag becomes the interval playback
 * loops over and that toolbar actions apply to.
 */

let loopInterval: Interval | null = null
/** The second end has been set (a drag happened), not just the start click. */
let rangeComplete = false

const WHOLE = Duration.getDurationOfType('wr')

/** Position of a beat's start (or end) as a share of a whole note. */
function endpoint(
  trackId: number,
  blockId: number,
  voiceId: number,
  beatId: number,
  includeBeat: boolean,
): RangeEndpoint {
  let ticks = 0
  const last = includeBeat ? beatId : beatId - 1
  for (let i = 0; i <= last; i += 1)
    ticks += Duration.getDurationOfNote(Song.getBeat({ trackId, blockId, voiceId, beatId: i }), false)
  return { trackId, blockId, voiceId, beatId, abstractTimePos: ticks / WHOLE }
}

function setLoop(interval: Interval | null): void {
  loopInterval = interval
  syncPlaybackLoopFromInterval(interval)
}

/** Starts a new range at a beat; drops the loop interval. */
export function startRange(trackId: number, blockId: number, voiceId: number, beatId: number): void {
  clearSequencerRange()
  selectionState.rangeStart = endpoint(trackId, blockId, voiceId, beatId, false)
  selectionState.rangeEnd = null
  rangeComplete = false
  if (loopInterval != null) {
    setLoop(null)
    if (Settings.songPlaying) playback.adaptToLoopChange(null)
  }
}

/** Moves the range's other end to a beat (while dragging). */
export function extendRange(trackId: number, blockId: number, voiceId: number, beatId: number): void {
  rangeComplete = true
  selectionState.rangeEnd = endpoint(trackId, blockId, voiceId, beatId, true)
}

export function clearRange(): void {
  selectionState.rangeStart = null
  selectionState.rangeEnd = null
  rangeComplete = false
  setLoop(null)
  clearSequencerRange()
}

/** Makes the range the loop interval (at the end of a drag); jumps there when playing. */
export function applyRangeAsLoop(): void {
  const { rangeStart, rangeEnd } = selectionState
  if (rangeStart == null || rangeEnd == null) return
  const interval = buildLoopIntervalFromOverlays(
    rangeStart,
    rangeEnd,
    (trackId, blockId, voiceId, beatId) =>
      Duration.getDurationOfNote(Song.getBeat({ trackId, blockId, voiceId, beatId }), false),
    WHOLE,
  )
  setLoop(interval)
  if (Settings.songPlaying) {
    playback.adaptToLoopChange(interval)
    // jumpToPosition takes ticks; the interval counts in whole notes
    playback.jumpToPosition(interval.startBlock, interval.startRatio * WHOLE, interval.startBeat)
  }
}

/** The beat of a bar that sounds at `ratio` (whole notes into the bar); `atEnd`: the beat ending there. */
function beatAtRatio(beats: readonly Beat[], ratio: number, atEnd: boolean): number {
  const ticks = ratio * WHOLE
  let start = 0
  for (let beatId = 0; beatId < beats.length; beatId += 1) {
    start += Duration.getDurationOfNote(beats[beatId], false)
    if (atEnd ? ticks <= start + 1e-6 : ticks < start - 1e-6) return beatId
  }
  return Math.max(0, beats.length - 1)
}

/**
 * The shown track or voice changed: the loop is a stretch of song time, so it stays and its
 * ends move to the new voice's beats at the same times (their beat numbers differ per track).
 * A range that isn't a loop yet (just a start click) is dropped.
 */
export function moveRangeToTrack(trackId: number, voiceId: number): void {
  const loop = currentLoopInterval()
  const bars = Song.measures[trackId]
  if (loop == null || bars?.[loop.startBlock]?.[voiceId] == null || bars[loop.endBlock]?.[voiceId] == null) {
    clearRange()
    return
  }
  const startBeat = beatAtRatio(bars[loop.startBlock][voiceId], loop.startRatio, false)
  const endBeat = beatAtRatio(bars[loop.endBlock][voiceId], loop.endRatio, true)
  selectionState.rangeStart = endpoint(trackId, loop.startBlock, voiceId, startBeat, false)
  selectionState.rangeEnd = endpoint(trackId, loop.endBlock, voiceId, endBeat, true)
  // same times, so playback keeps looping exactly where it did
  setLoop({ ...loop, trackId, startBeat, endBeat })
}

/**
 * Track `deleted` was removed: the range and loop on a later track move down one. A loop on
 * the deleted (shown) track stays: `switchTrack` re-anchors it on the track shown next.
 */
export function adaptRangeToTrackRemove(deleted: number): void {
  const { rangeStart, rangeEnd } = selectionState
  const loopOnDeleted = loopInterval?.trackId === deleted
  if (
    (loopOnDeleted && Song.currentTrackId !== deleted) ||
    (rangeStart?.trackId === deleted && !loopOnDeleted)
  ) {
    clearRange()
    return
  }
  if (rangeStart != null && rangeStart.trackId > deleted) rangeStart.trackId -= 1
  if (rangeEnd != null && rangeEnd.trackId > deleted) rangeEnd.trackId -= 1
  if (loopInterval != null && loopInterval.trackId > deleted) {
    setLoop({ ...loopInterval, trackId: loopInterval.trackId - 1 })
  }
}

/**
 * After an edit, undo or redo: a range or loop whose ends point at bars or beats that no longer
 * exist is re-anchored at the same times (as on a track switch), or dropped when its bars are
 * gone. Pasting over a range, splitting rests and undoing new bars used to leave them stale,
 * and the next Delete threw on the missing beat (found by tests/editSequences.property.test.ts).
 */
export function repairRangeAfterEdit(): void {
  if (selectionState.rangeStart == null && selectionState.rangeEnd == null && loopInterval == null) return
  if (rangeOutsideBars()) clearRange()
  else if (rangeOnMissingBeats()) {
    const loop = loopInterval
    if (rangeComplete && loop != null) moveRangeToTrack(loop.trackId, rangeVoice())
    else clearRange()
  }
}

const rangeVoice = () => selectionState.rangeStart?.voiceId ?? Song.currentVoiceId

function rangeOutsideBars(): boolean {
  const { rangeStart, rangeEnd } = selectionState
  const blocks = [rangeStart?.blockId, rangeEnd?.blockId, loopInterval?.startBlock, loopInterval?.endBlock]
  return blocks.some((blockId) => blockId != null && blockId >= Song.measureMeta.length)
}

function rangeOnMissingBeats(): boolean {
  const ends: BeatRef[] = []
  for (const end of [selectionState.rangeStart, selectionState.rangeEnd]) if (end != null) ends.push(end)
  const loop = loopInterval
  if (loop != null) {
    const voiceId = rangeVoice()
    ends.push({ trackId: loop.trackId, blockId: loop.startBlock, voiceId, beatId: loop.startBeat })
    ends.push({ trackId: loop.trackId, blockId: loop.endBlock, voiceId, beatId: loop.endBeat })
  }
  return ends.some((end) => Song.findBeat(end) == null)
}

/** The interval playback loops over, or null without a finished range. */
export function currentLoopInterval(): Interval | null {
  return rangeComplete ? loopInterval : null
}

/**
 * Moves one end of the range (an A/B handle on the tab, Big win 28) to a beat of its voice;
 * the other end stays, and the moved end never passes it. `applyRangeAsLoop` makes it the
 * loop when the drag ends.
 */
export function moveRangeEdge(edge: 'start' | 'end', blockId: number, beatId: number): void {
  const ordered = orderedRange()
  if (ordered == null) return
  const [first, last] = ordered
  const { trackId, voiceId } = first
  const before = (a: { blockId: number; beatId: number }, b: { blockId: number; beatId: number }) =>
    a.blockId < b.blockId || (a.blockId === b.blockId && a.beatId < b.beatId)
  let start: { blockId: number; beatId: number } = first
  let end: { blockId: number; beatId: number } = last
  if (edge === 'start') start = before(last, { blockId, beatId }) ? last : { blockId, beatId }
  else end = before({ blockId, beatId }, first) ? first : { blockId, beatId }
  selectionState.rangeStart = endpoint(trackId, start.blockId, voiceId, start.beatId, false)
  selectionState.rangeEnd = endpoint(trackId, end.blockId, voiceId, end.beatId, true)
  rangeComplete = true
}

/** The range with its start before its end, however it was dragged. */
export function orderedRange(): [RangeEndpoint, RangeEndpoint] | null {
  const { rangeStart: a, rangeEnd: b } = selectionState
  if (a == null || b == null) return null
  const aFirst = a.blockId < b.blockId || (a.blockId === b.blockId && a.beatId <= b.beatId)
  return aFirst ? [a, b] : [b, a]
}

export interface NoteInRange {
  trackId: number
  blockId: number
  voiceId: number
  beatId: number
  string: number
  note: Note
}

export interface BeatInRange {
  trackId: number
  blockId: number
  voiceId: number
  beatId: number
  beat: Beat
}

export interface RangeContent {
  notes: NoteInRange[]
  blocks: number[]
  /** Beats that have at least one note (all beats for the single-cursor case). */
  beats: BeatInRange[]
}

/**
 * What toolbar actions work on: every note in `interval` (default: the loop
 * interval) on the cursor's track and voice, or just the note under the
 * cursor when there is no interval on the current track.
 */
export function notesInRange(interval: Interval | null = currentLoopInterval()): RangeContent | null {
  const { trackId, voiceId, blockId } = selectionState.cursor
  if (Song.measures[trackId]?.[blockId]?.[voiceId] == null) return null
  return interval == null || interval.trackId !== Song.currentTrackId
    ? cursorContent()
    : intervalContent(interval)
}

function cursorContent(): RangeContent {
  const { trackId, voiceId, blockId, beatId, string } = selectionState.cursor
  const beat = Song.getBeat({ trackId, blockId, voiceId, beatId })
  const note = beat.notes?.[string]
  return {
    notes: note != null ? [{ trackId, blockId, voiceId, beatId, string, note }] : [],
    blocks: [blockId],
    beats: [{ trackId, blockId, voiceId, beatId, beat }],
  }
}

/** Notes of the cursor's track and voice inside `interval`. */
function intervalContent(interval: Interval): RangeContent {
  const { trackId, voiceId } = selectionState.cursor
  const content: RangeContent = { notes: [], blocks: [], beats: [] }
  for (let blockId = interval.startBlock; blockId <= interval.endBlock; blockId += 1) {
    const bar = Song.measures[trackId][blockId]?.[voiceId]
    if (bar == null) continue
    const first = blockId === interval.startBlock ? interval.startBeat : 0
    const last = blockId === interval.endBlock ? interval.endBeat : bar.length - 1
    for (let beatId = first; beatId <= last; beatId += 1) {
      const beat = bar[beatId]
      const before = content.notes.length
      beat?.notes?.forEach((note, string) => {
        if (note != null) content.notes.push({ trackId, blockId, voiceId, beatId, string, note })
      })
      if (content.notes.length > before) content.beats.push({ trackId, blockId, voiceId, beatId, beat })
    }
    content.blocks.push(blockId)
  }
  return content
}

/** Whether the range (however dragged) contains a note. */
export function rangeHasNotes(): boolean {
  const range = orderedRange()
  if (range == null) return false
  const [start, end] = range
  const content = notesInRange({
    trackId: start.trackId,
    startBlock: start.blockId,
    startBeat: start.beatId,
    startRatio: start.abstractTimePos,
    endBlock: end.blockId,
    endBeat: end.beatId,
    endRatio: end.abstractTimePos,
  })
  return content != null && content.notes.length > 0
}
