import Song from '../../stores/song'
import { compressGtContent, serializeSongContent, withPracticePart } from '../../utils/gtSerialization'
import { typedEventBus } from '../../utils/typedEventBus'
import { currentPracticeMemory } from '../practiceMemory'
import { autosaveHooks, restoreAutosave } from '../songAutosave'
import { followConnection, registerServiceWorker } from './serviceWorkerClient'
import { openLaunchedFiles, warnInPrivateWindow } from './draftSafety'
import { followSongLinks, openSongLinkFromAddress } from './songLink'
import { TabSync, type ChannelLike } from './tabSync'

/**
 * Offline and keeping the drafts (Big win 22), started by `backgroundServices.ts` once the
 * editor is up: a song link in the address, the connection, files from the installed app,
 * the private-window warning, two tabs on one song and, in production builds, the service worker.
 */
export function startOfflineServices(): void {
  startTabSync()
  openSongLinkFromAddress()
  followSongLinks()
  followConnection()
  openLaunchedFiles()
  warnInPrivateWindow()
  void registerServiceWorker().catch((error) =>
    console.warn('[offline] service worker not registered:', error),
  )
}

function startTabSync(): void {
  if (typeof BroadcastChannel === 'undefined') return
  const sync = new TabSync(new BroadcastChannel('serenetab-tabs') as unknown as ChannelLike, {
    content: serializeSongContent,
    document: () => withPracticePart(serializeSongContent(), currentPracticeMemory()),
    title: () => Song.songDescription?.title || 'Untitled',
    // the other tab's state, unsaved as it was there
    load: (document) => void restoreAutosave({ bytes: compressGtContent(document) }),
  })
  typedEventBus.on('song-loaded', () => sync.songLoaded())
  autosaveHooks.onSnapshot = (content) => sync.snapshot(content)
  window.addEventListener('pagehide', () => sync.closing())
}
