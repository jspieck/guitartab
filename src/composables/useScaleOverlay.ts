import { computed } from 'vue'
import { songState } from '../stores/songState'
import { selectionState } from '../stores/selectionState'
import { playbackTransportState } from '../stores/playbackTransportState'
import { renderVersionState } from '../stores/renderVersionState'
import { showNotification } from '../stores/notificationState'
import { scaleOverlayState } from '../stores/scaleOverlayState'
import { placeNoteOnString } from '../services/editor/noteEntry'
import { chordAtBeat, keyAt } from '../services/harmonyContext'
import { chordOverlay, keyOverlay, keySpelling, overlayDots, type Overlay } from '../utils/musicTheory'
import type { FretboardMark } from '../utils/fretboard'

/**
 * The scale/arpeggio overlay of a fretboard (Big win 44): the key of the bar or the chord at
 * the beat that is playing (or at the cursor when stopped), as dots with note names; a click
 * on a dot enters that note at the cursor. Used by the fretboard dock and the guitar dialog.
 */
export function useScaleOverlay() {
  const position = computed(() =>
    playbackTransportState.isPlaying
      ? { blockId: playbackTransportState.blockId, beatId: playbackTransportState.beatId }
      : { blockId: selectionState.cursor.blockId, beatId: selectionState.cursor.beatId },
  )

  const overlay = computed<Overlay | null>(() => {
    const kind = scaleOverlayState.kind
    if (kind === 'off') return null
    // chord names and key signatures are read raw: any edit bumps this
    void renderVersionState.song
    const { blockId, beatId } = position.value
    if (blockId < 0) return null
    if (kind !== 'arpeggio') return keyOverlay(keyAt(blockId), kind)
    const found = chordAtBeat(blockId, songState.currentVoiceId, Math.max(0, beatId))
    return found?.chord ? chordOverlay(found.chord) : null
  })

  const label = computed(() => {
    if (scaleOverlayState.kind === 'off') return ''
    return overlay.value?.label ?? 'no chord name here yet'
  })

  const marks = computed<FretboardMark[]>(() => {
    const shown = overlay.value
    const track = songState.tracks[songState.currentTrackId]
    if (shown == null || track == null) return []
    const names = keySpelling(keyAt(Math.max(0, position.value.blockId)))
    const tuning = track.strings.slice(0, track.numStrings)
    return overlayDots(shown, tuning, track.capo ?? 0).map((dot) => ({
      string: dot.string,
      neckFret: dot.neckFret,
      scale: dot.root ? 'root' : 'tone',
      label: names[((dot.pitch % 12) + 12) % 12],
    }))
  })

  /** A dot clicked: its note at the cursor's beat, on that string. */
  function pick(string: number, tabFret: number): void {
    if (tabFret < 0) return
    if (playbackTransportState.isPlaying || !placeNoteOnString(string, tabFret))
      showNotification('Click a beat in the tab first: a dot then enters its note there.', 'info')
  }

  return { overlay, label, marks, pick }
}
