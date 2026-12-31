import Song from '../stores/song'
import Settings from '../stores/settingsState'
import { selectionState } from '../stores/selectionState'
import { markerSections } from '../utils/markerSections'
import playback from './playback'
import { focusEditorPosition } from './editorNavigation'
import { isSectionLooped, toggleSectionLoop } from './sectionLoops'

/** What the phone's transport and song neck do on top of `playback` and the loop commands. */

/** Goes to the start of a bar: playback continues there, or the cursor and Play start there. */
export function goToBar(bar: number): void {
  const trackId = Song.currentTrackId
  const voiceId = Song.currentVoiceId
  const last = Math.max(0, Song.measureMeta.length - 1)
  const blockId = Math.min(last, Math.max(0, Math.floor(bar)))
  if (Settings.songPlaying) {
    playback.jumpToBeat(trackId, blockId, voiceId, 0)
    return
  }
  focusEditorPosition(
    { trackId, voiceId, blockId, beatId: 0, string: selectionState.cursor.string },
    { updatePlaybackPosition: false },
  )
  playback.setPlayPosition(trackId, blockId, voiceId, 0)
}

export function stepBar(direction: -1 | 1): void {
  if (!Settings.songPlaying) goToBar(selectionState.cursor.blockId + direction)
  else if (direction < 0) playback.stepBackward()
  else playback.stepForward()
}

/** Turns a section's loop on or off; a stopped song goes to the start of the new loop. */
export function toggleSection(startBlock: number): void {
  toggleSectionLoop(startBlock)
  const section = markerSections(Song.measureMeta).find((entry) => entry.startBlock === startBlock)
  if (section && !Settings.songPlaying && isSectionLooped(section.startBlock, section.endBlock))
    goToBar(section.startBlock)
}
