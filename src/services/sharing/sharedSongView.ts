import { nextTick } from 'vue'
import type { ShareView } from '../../types/backendApi'
import Song from '../../stores/song'
import { libraryState } from '../../stores/libraryState'
import { showNotification } from '../../stores/notificationState'
import { clampPlaybackRate, setPlaybackRate } from '../../stores/practiceState'
import { sharedSongState } from '../../stores/sharedSongState'
import { typedEventBus } from '../../utils/typedEventBus'
import { base64ToBytes, errorText, shareApi, shareIdFromPath } from '../backend/accountApi'
import { DIALOGS, openDialog } from '../dialogs/dialogs'
import { scrollToSvgBlock } from '../editor/navigationController'
import { loopBars } from '../sectionLoops'
import { isSongDirty, loadKeepingDraftOffer } from '../songAutosave'
import { loadGtBytes } from '../songImport'

/**
 * The viewer of a share link (Big win 49), loaded lazily on the page `/s/<id>`. It shows the
 * song's newest version at the bar, loop and speed the owner chose, with a banner
 * (`SharedSongBanner.vue`): who shared it, "Save a copy to my library", "Report".
 *
 * Read-only means the shared song itself: the viewer can try things in the editor, but nothing
 * reaches the owner's copy, and the edits stay on this device until the viewer saves a copy.
 * Opening any other song leaves the viewer (the address goes back to the app's own).
 */

export const SHARED_TAG = 'shared with me'
const LINK_GONE = 'This link does not exist or was turned off.'

let listening = false
let loading = false
let editNoticeShown = false

function onSongLoaded(): void {
  if (!loading && sharedSongState.id) leaveSharedSong()
}

function onSongChanged(): void {
  // Loading, the loop and the speed send this too; only a real edit makes the song differ.
  if (loading || editNoticeShown || sharedSongState.status !== 'ready' || !isSongDirty()) return
  editNoticeShown = true
  showNotification(
    "You're changing a shared song: the original stays as it is, your changes stay on this device.",
    'info',
    { label: 'Save a copy', run: () => void saveSharedCopy() },
  )
}

function listen(): void {
  if (listening) return
  listening = true
  typedEventBus.on('song-loaded', onSongLoaded)
  typedEventBus.on('song-data-changed', onSongChanged)
}

/** The page's own share link, from its address. */
export async function openSharedSongFromPage(): Promise<void> {
  const id = shareIdFromPath(window.location.pathname)
  if (!id) {
    sharedSongState.id = 'invalid'
    sharedSongState.status = 'error'
    sharedSongState.error = LINK_GONE
    return
  }
  await openSharedSong(id)
}

export async function openSharedSong(id: string): Promise<boolean> {
  listen()
  Object.assign(sharedSongState, { id, status: 'loading', error: '', title: '', artist: '', sharedBy: '' })
  editNoticeShown = false
  const result = await shareApi.open(id)
  if (sharedSongState.id !== id) return false
  if (!result.ok) {
    sharedSongState.status = 'error'
    sharedSongState.error = result.code === 'NOT_FOUND' ? LINK_GONE : errorText(result.code)
    return false
  }
  const { share, data } = result.data
  loading = true
  try {
    loadKeepingDraftOffer(() => loadGtBytes(base64ToBytes(data)))
  } catch (error) {
    sharedSongState.status = 'error'
    sharedSongState.error = `This song couldn't be opened: ${error instanceof Error ? error.message : String(error)}`
    return false
  } finally {
    loading = false
  }
  Object.assign(sharedSongState, {
    status: 'ready',
    title: share.title,
    artist: share.artist,
    sharedBy: share.sharedBy,
  })
  await applyShareView(share)
  return true
}

/** Speed, loop and start bar as the owner chose them (bars beyond the song are clamped). */
export async function applyShareView(view: ShareView): Promise<void> {
  if (view.speed) setPlaybackRate(clampPlaybackRate(view.speed / 100))
  if (view.loop) loopBars(view.loop.start, view.loop.end)
  const bars = Song.measureMeta.length
  const bar = view.bar ?? view.loop?.start ?? null
  if (bar == null || bars === 0) return
  const blockId = Math.min(bars - 1, Math.max(0, bar))
  const trackId = Song.currentTrackId
  const voiceId = Song.currentVoiceId
  typedEventBus.emit('navigation.setClickedPos', { trackId, voiceId, blockId, beatId: 0, string: 0 })
  // After the layout of the new song exists.
  await nextTick()
  requestAnimationFrame(() => scrollToSvgBlock(trackId, voiceId, blockId))
}

/** The editor shows the user's own song again: no banner, the app's own address. */
export function leaveSharedSong(): void {
  sharedSongState.id = null
  if (window.location.pathname.startsWith('/s/')) {
    history.replaceState(history.state, '', `/${window.location.hash}`)
  }
}

/**
 * "Save a copy to my library": the editor's song (with any changes the viewer made) becomes a
 * song of their own, tagged "shared with me". Signed out, the library dialog asks to sign in.
 */
export async function saveSharedCopy(): Promise<void> {
  const sync = await import('../library/librarySync')
  if (!libraryState.checked) await sync.refreshAccount()
  if (!libraryState.user) {
    showNotification('Sign in or create a free account to keep a copy in your library.')
    void openDialog(DIALOGS.LIBRARY)
    return
  }
  if (await sync.saveCurrentSongToLibrary('', [SHARED_TAG])) leaveSharedSong()
}

export function reportSharedSong(): void {
  if (sharedSongState.id) void openDialog(DIALOGS.REPORT_SHARE, { shareId: sharedSongState.id })
}

/** Tests. */
export function resetSharedSongViewForTests(): void {
  if (listening) {
    typedEventBus.off('song-loaded', onSongLoaded)
    typedEventBus.off('song-data-changed', onSongChanged)
  }
  listening = false
  loading = false
  editNoticeShown = false
  Object.assign(sharedSongState, {
    id: null,
    status: 'loading',
    error: '',
    title: '',
    artist: '',
    sharedBy: '',
  })
}
