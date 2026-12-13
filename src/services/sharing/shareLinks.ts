import type { ShareCreatePayload, ShareMeta } from '../../types/backendApi'
import { libraryState } from '../../stores/libraryState'
import { practiceState } from '../../stores/practiceState'
import { selectionState } from '../../stores/selectionState'
import { bytesToBase64, shareApi } from '../backend/accountApi'
import { currentLoopInterval } from '../editor/rangeSelection'
import { openSongIsSaved } from '../library/librarySync'

/**
 * The owner's side of share links (Big win 49), used by the Share dialog: where the editor
 * stands now (to offer "start here", "with this loop", "at this speed"), and the preview image,
 * drawn when a link is made and again when the song has changed since.
 */

/** The open song's bar, loop and speed; only for the library song open in the editor. */
export interface EditorShareView {
  bar: number
  loop: { start: number; end: number } | null
  /** Percent; 100 is the song's tempo. */
  speed: number
}

export function editorShareView(): EditorShareView {
  const loop = currentLoopInterval() != null ? orderedRangeBars() : null
  return {
    bar: selectionState.cursor.blockId,
    loop,
    speed: Math.round(practiceState.playbackRate * 100),
  }
}

function orderedRangeBars(): { start: number; end: number } | null {
  const { rangeStart, rangeEnd } = selectionState
  if (rangeStart == null || rangeEnd == null) return null
  return {
    start: Math.min(rangeStart.blockId, rangeEnd.blockId),
    end: Math.max(rangeStart.blockId, rangeEnd.blockId),
  }
}

/** Whether the editor shows exactly this library song's newest saved version (so it can be drawn). */
export function editorShowsSavedSong(songId: string): boolean {
  return libraryState.open?.songId === songId && openSongIsSaved()
}

/** The link opens, as far as the owner's list knows (the server decides). */
export function shareIsLive(share: ShareMeta, now = Date.now()): boolean {
  return !share.takenDownAt && (!share.expiresAt || new Date(share.expiresAt).getTime() > now)
}

/** "Bar 5 · loop 5–8 · 75 %", what a link opens with ('' for none of them). */
export function describeShareView(view: Pick<ShareCreatePayload, 'bar' | 'loop' | 'speed'>): string {
  const parts: string[] = []
  if (view.loop)
    parts.push(
      view.loop.start === view.loop.end
        ? `loop bar ${view.loop.start + 1}`
        : `loop bars ${view.loop.start + 1}–${view.loop.end + 1}`,
    )
  else if (view.bar != null) parts.push(`from bar ${view.bar + 1}`)
  if (view.speed != null && view.speed !== 100) parts.push(`${view.speed} % speed`)
  return parts.join(' · ')
}

/**
 * Draws the open song's first row and uploads it to the live links whose image is older than
 * the song. Returns the links as the server has them now. Nothing happens when the editor
 * doesn't show this song's saved version (the image would show something else).
 */
export async function refreshPreviews(songId: string, shares: ShareMeta[]): Promise<ShareMeta[]> {
  const open = libraryState.open
  if (!open || !editorShowsSavedSong(songId)) return shares
  const stale = shares.filter((share) => shareIsLive(share) && share.previewRevision !== open.revision)
  if (stale.length === 0) return shares
  const { captureTabPreview } = await import('./sharePreview')
  let image: Uint8Array | null = null
  try {
    image = await captureTabPreview()
  } catch (error) {
    console.warn('[share] the preview image could not be drawn:', error)
  }
  if (!image) return shares
  const data = bytesToBase64(image)
  const updated = new Map<string, ShareMeta>()
  for (const share of stale) {
    const result = await shareApi.uploadPreview(share.id, data, open.revision)
    if (result.ok) updated.set(share.id, result.data.share)
  }
  return shares.map((share) => updated.get(share.id) ?? share)
}

/** Copies the link; false when the browser doesn't allow it (the dialog then selects the text). */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    return false
  }
}
