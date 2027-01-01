import Song from '../../stores/song'
import { recordTrackEdit } from '../editor/songSettingsCommands'
import { editsBlocked } from '../../stores/readOnlyState'
import { isBarMuted, setMutedBars } from '../../utils/mutedBars'

/** Switching a track off for one section (Big win 53). */

/** Whether the track is silent in these bars; 'mixed' in some of them. */
export function mutedIn(trackId: number, first: number, end: number): boolean | 'mixed' {
  const track = Song.tracks[trackId]
  let muted = 0
  for (let bar = first; bar < end; bar += 1) if (isBarMuted(track, bar)) muted += 1
  return muted === 0 ? false : muted === end - first || 'mixed'
}

/** One undo step. */
export function muteBars(trackId: number, first: number, end: number, muted: boolean, where: string): void {
  const track = Song.tracks[trackId]
  if (track == null || editsBlocked()) return
  const others = (track.mutedBars ?? []).filter((bar) => bar < first || bar >= end)
  const these = Array.from({ length: muted ? end - first : 0 }, (_, i) => first + i)
  recordTrackEdit(`${muted ? 'Mute' : 'Unmute'} ${track.name || 'track'} in ${where}`, trackId, () =>
    setMutedBars(track, [...others, ...these]),
  )
}
