import LZString from 'lz-string'
import Song from '../../stores/song'
import { setReadOnly } from '../../stores/readOnlyState'
import { showNotification } from '../../stores/notificationState'
import { compressGtContent, serializeSongContent, withPracticePart } from '../../utils/gtSerialization'
import { currentPracticeMemory } from '../practiceMemory'
import { loadGtBytes } from '../songImport'
import { confirmReplaceUnsavedSong, loadKeepingDraftOffer } from '../songAutosave'
import { showUserError } from '../userNotifications'

/**
 * Song links without an account (Big win 22): the whole song as a .gt text, LZ-compressed into
 * the address's fragment (`/#song=…`). The fragment never reaches a server, so nothing is
 * uploaded or kept anywhere; the link is the song. Opening one shows the song read-only (the
 * visitor's own drafts stay as they were) with "Edit a copy". Share links with an account
 * (`/s/<id>`, Big win 49) are short and can be turned off; these are neither.
 */

export const SONG_LINK_PREFIX = '#song='
/** Longer links get a hint: chat apps and some mail programs cut them. */
export const LONG_LINK_CHARS = 8000

export function songLinkFor(document: string, base: string): string {
  return `${base}${SONG_LINK_PREFIX}${LZString.compressToEncodedURIComponent(document)}`
}

/** The .gt text in a `#song=` fragment; null when there is none or it is damaged. */
export function songFromLink(hash: string): string | null {
  if (!hash.startsWith(SONG_LINK_PREFIX)) return null
  try {
    const text = LZString.decompressFromEncodedURIComponent(hash.slice(SONG_LINK_PREFIX.length))
    return text != null && text.split('%%%').length >= 6 ? text : null
  } catch {
    return null
  }
}

/** Copies a link to the open song (with its speed and loop) and says how long it is. */
export async function copySongLink(
  clipboard: Pick<Clipboard, 'writeText'> | undefined = navigator.clipboard,
): Promise<string> {
  const document = withPracticePart(serializeSongContent(), currentPracticeMemory())
  const url = songLinkFor(document, `${location.origin}${import.meta.env.BASE_URL}`)
  const size = url.length < 1024 ? `${url.length} characters` : `${Math.round(url.length / 1024)} KB`
  try {
    if (!clipboard) throw new Error('no clipboard')
    await clipboard.writeText(url)
  } catch {
    // the clipboard can be refused (no focus, permissions): show the link to copy by hand
    window.prompt('Copy this link to the song:', url)
    return url
  }
  showNotification(
    url.length > LONG_LINK_CHARS
      ? `Link copied (${size}). It's long: some chat apps cut such links; send the .gt file instead if it doesn't open.`
      : `Link copied (${size}). It holds the whole song; nothing is uploaded.`,
  )
  return url
}

/** Back to the address without the song, so a reload opens the visitor's own work again. */
function forgetLinkInAddress(): void {
  if (typeof location === 'undefined') return
  if (location.hash.startsWith(SONG_LINK_PREFIX))
    history.replaceState(null, '', location.pathname + location.search)
}

/** Opens the song of a `#song=` address read-only. False when there is none. */
export function openSongLinkFromAddress(hash = location.hash): boolean {
  if (!hash.startsWith(SONG_LINK_PREFIX)) return false
  const text = songFromLink(hash)
  if (text == null) {
    showUserError('This song link is damaged or incomplete: it may have been cut off when it was sent.')
    forgetLinkInAddress()
    return false
  }
  try {
    loadKeepingDraftOffer(() => loadGtBytes(compressGtContent(text)))
  } catch (error) {
    console.error('Song link could not be opened', error)
    showUserError("This song link couldn't be opened.")
    forgetLinkInAddress()
    return false
  }
  setReadOnly('link', Song.songDescription?.title || 'Untitled', () => {
    forgetLinkInAddress()
    showNotification('This is your copy now: your changes are kept in your drafts.')
  })
  return true
}

/** A link pasted into the address bar of an open tab changes only the fragment. */
export function followSongLinks(): void {
  window.addEventListener('hashchange', () => {
    if (!location.hash.startsWith(SONG_LINK_PREFIX)) return
    if (confirmReplaceUnsavedSong('the linked song')) openSongLinkFromAddress()
    else forgetLinkInAddress()
  })
}
