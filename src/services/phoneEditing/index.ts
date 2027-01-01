import { layoutModeState } from '../../stores/layoutModeState'
import { playbackTransportState } from '../../stores/playbackTransportState'
import { selectionState } from '../../stores/selectionState'
import Song from '../../stores/song'
import { playNote } from '../editor/noteEntry'
import { startTouchSelection } from './touchSelection'

/** Sounds the note at the cursor, if there is one. */
export function soundNoteAtCursor(): void {
  const { trackId, blockId, voiceId, beatId, string } = selectionState.cursor
  const note = Song.findBeat({ trackId, blockId, voiceId, beatId })?.notes?.[string]
  if (note != null) playNote(trackId, blockId, voiceId, beatId, string, note.fret)
}

/**
 * Editing by touch (Big win 51, phase D): hold and drag selects, a tapped note sounds. Started by
 * `PhoneShell` a moment after the first screen; returns a function that stops it.
 */
export function startPhoneEditing(): () => void {
  const container = document.getElementById('mainContent')
  if (container == null) return () => {}
  const stopSelecting = startTouchSelection(container)
  // The click comes last of a tap's events: the cursor is on the tapped beat by then. Swipes and
  // holds have no click (touchGestures.ts).
  const onClick = (event: MouseEvent) => {
    if (!layoutModeState.editing || playbackTransportState.isPlaying) return
    if ((event.target as Element).hasAttribute('data-string')) soundNoteAtCursor()
  }
  container.addEventListener('click', onClick)
  return () => {
    stopSelecting()
    container.removeEventListener('click', onClick)
  }
}
