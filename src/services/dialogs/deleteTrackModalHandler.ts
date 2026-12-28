import { resetScoreTracks } from '../../stores/scoreViewState'
import { selectionState } from '../../stores/selectionState'
import { BaseModalHandler } from './baseModalHandler'
import Song from '../../stores/song'
import { undoHistory } from '../editor/editCommands'
import { requestTrackDeleteRender } from '../editor/renderCommands'
import { notifySongDataChanged } from '../appEvents'
import { switchTrack } from '../editor/trackLoading'
import { adaptRangeToTrackRemove } from '../editor/rangeSelection'
import { sequencerState, setSequencerIndicator } from '../../stores/sequencerState'
import { audioGraph } from '../audio/audioGraph'
import { DIALOGS } from './dialogs'

export class DeleteTrackModalHandler extends BaseModalHandler {
  private trackToDelete?: number

  constructor() {
    super(DIALOGS.DELETE_TRACK.id, 'Delete')
  }

  openModal(params: { trackId: number }) {
    this.trackToDelete = params.trackId
    this.showModal()
  }

  /** The dialog's Delete button. */
  confirm(): void {
    if (this.trackToDelete !== undefined) this.handleTrackDeletion(this.trackToDelete)
    this.closeModal()
  }

  private handleTrackDeletion(trackId: number) {
    // Update song data
    Song.measures.splice(trackId, 1)
    Song.tracks.splice(trackId, 1)
    Song.playBackInstrument.splice(trackId, 1)
    // per track too: left alone, the next track got the deleted one's chord library
    Song.chordsMap.splice(trackId, 1)
    Song.measureMoveHelper.splice(trackId, 1)

    // The buses are per track number: the tracks after it played through their old neighbour's.
    audioGraph.updateBusses(Song.playBackInstrument)

    // Update handlers and UI
    undoHistory.adaptToTrackRemove(trackId)
    // the score's track choice holds track numbers: show all again
    resetScoreTracks()
    requestTrackDeleteRender(trackId)

    // everything that holds a track number moves down with the tracks after the deleted one
    adaptRangeToTrackRemove(trackId)
    this.updateMarkedNote(trackId)
    this.updateCurrentTrack(trackId)
    setSequencerIndicator(Song.currentTrackId, sequencerState.indicator.blockId)
    notifySongDataChanged()
  }

  private updateMarkedNote(trackId: number) {
    // the cursor on the deleted track is moved by switchTrack below
    if (selectionState.cursor.trackId > trackId) {
      selectionState.cursor.trackId = Math.max(0, selectionState.cursor.trackId - 1)
    }
  }

  private updateCurrentTrack(trackId: number) {
    if (Song.currentTrackId === trackId) {
      const target = Math.max(0, trackId - 1)
      // the old track's bars are gone: switchTrack reads the cursor's bar on the new track
      selectionState.cursor.trackId = Math.min(selectionState.cursor.trackId, Song.measures.length - 1)
      switchTrack(target, 0, true, null)
    } else if (Song.currentTrackId > trackId) {
      Song.currentTrackId -= 1
    }
  }
}
