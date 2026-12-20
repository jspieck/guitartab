import { reactive } from 'vue'
import { showNotification } from './notificationState'

/**
 * Read-only mode (Big win 22): edits are refused while the song is being edited in another tab
 * (`services/offline/tabSync.ts`) or was opened from a `#song=` link (`songLink.ts`). The undo
 * history (`editCommands.ts`) asks `editsBlocked()` before every edit, undo and redo.
 */
export type ReadOnlyReason = 'other-tab' | 'link'

export const readOnlyState = reactive({
  reason: null as ReadOnlyReason | null,
  /** the song's title, for the banner */
  title: '',
})

/** What the banner's button does ("Edit here", "Edit a copy"); set with the reason. */
let leave: (() => void) | null = null
let lastRefusal = 0

export function setReadOnly(
  reason: ReadOnlyReason | null,
  title = '',
  onLeave: (() => void) | null = null,
): void {
  readOnlyState.reason = reason
  readOnlyState.title = title
  leave = reason == null ? null : onLeave
}

/** The banner's button: ends read-only mode the way the reason needs. */
export function leaveReadOnly(): void {
  const run = leave
  setReadOnly(null)
  run?.()
}

/** True (and says why, at most every 4 s) when the song can't be edited now. */
export function editsBlocked(now = Date.now()): boolean {
  if (readOnlyState.reason == null) return false
  if (now - lastRefusal > 4000) {
    lastRefusal = now
    showNotification(
      readOnlyState.reason === 'link'
        ? 'This song was opened from a link and is read-only.'
        : 'Read-only: this song is being edited in another tab.',
      'info',
      { label: readOnlyState.reason === 'link' ? 'Edit a copy' : 'Edit here', run: leaveReadOnly },
    )
  }
  return true
}
