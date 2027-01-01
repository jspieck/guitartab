import { setPhoneMode } from '../stores/layoutModeState'
import Song from '../stores/song'
import { typedEventBus } from '../utils/typedEventBus'
import { notifySongDataChanged } from './appEvents'
import { undoHistory } from './editor/editCommands'
import { loadSongIntoEditor } from './editor/trackLoading'
import { applyPracticeMemory } from './practiceMemory'
import { confirmReplaceUnsavedSong, markSongSaved } from './songAutosave'

/** Replaces the song with an empty one, ready to write in. False when the user keeps theirs. */
export function newSong(ask?: (message: string) => boolean): boolean {
  if (!confirmReplaceUnsavedSong('New song', ask)) return false
  Song.initEmptySong()
  loadSongIntoEditor(0)
  // Not what this browser remembers: every untitled song looks the same to that memory.
  applyPracticeMemory({ playbackRate: 1, loop: null })
  undoHistory.clear()
  markSongSaved()
  notifySongDataChanged()
  typedEventBus.emit('song-loaded')
  setPhoneMode('edit')
  return true
}
