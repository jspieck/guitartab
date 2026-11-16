import Song from '../../stores/song'
import { selectionState } from '../../stores/selectionState'
import { sequencerState } from '../../stores/sequencerState'
import { currentLoopInterval } from './rangeSelection'

/**
 * The editor state that holds track, bar and beat numbers (cursor, loop, sequencer
 * indicator) must point at the shown track and at bars that exist. Track switches, adding and
 * deleting tracks and song loads each used to leave one of them stale, which showed up later as
 * a vanished loop or indicator. Tests call this after every step; empty means consistent.
 */
export function editorStateProblems(): string[] {
  const problems: string[] = []
  const trackId = Song.currentTrackId
  const bars = Song.measures[trackId]
  if (bars == null) return [`shown track ${trackId} does not exist (${Song.measures.length} tracks)`]

  const { cursor } = selectionState
  if (cursor.trackId !== trackId) problems.push(`cursor on track ${cursor.trackId}, shown track ${trackId}`)
  if (cursor.voiceId !== Song.currentVoiceId)
    problems.push(`cursor in voice ${cursor.voiceId}, shown voice ${Song.currentVoiceId}`)
  if (Song.findBeat(cursor) == null)
    problems.push(`cursor beat ${cursor.blockId}/${cursor.beatId} does not exist on track ${cursor.trackId}`)

  const loop = currentLoopInterval()
  if (loop != null) {
    if (loop.trackId !== trackId) problems.push(`loop on track ${loop.trackId}, shown track ${trackId}`)
    if (loop.startBlock > loop.endBlock || loop.endBlock >= bars.length)
      problems.push(`loop bars ${loop.startBlock}–${loop.endBlock} outside 0–${bars.length - 1}`)
  }

  const { indicator } = sequencerState
  if (indicator.trackId !== trackId)
    problems.push(`sequencer indicator on track ${indicator.trackId}, shown track ${trackId}`)
  if (indicator.blockId < 0 || indicator.blockId >= bars.length)
    problems.push(`sequencer indicator on bar ${indicator.blockId}, song has ${bars.length}`)
  return problems
}
