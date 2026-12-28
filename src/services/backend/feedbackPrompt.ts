import { anyDialogOpen } from '../../stores/dialogState'
import { notificationState, showNotification } from '../../stores/notificationState'
import Settings from '../../stores/settingsState'
import { DIALOGS, openDialog } from '../dialogs/dialogs'

/**
 * Asks "How is it going?" once, in the tenth session (Big win 36), with a button to the
 * feedback form in About. The session count stays in this browser. Only in builds with a
 * backend (`backgroundServices.ts`), since the form needs one.
 */

const SESSIONS_KEY = 'guitartab:sessions'
export const PROMPT_SESSION = 10
/** A reload or a second tab within this time belongs to the same session. */
const SESSION_GAP_MS = 30 * 60 * 1000
/** Not on arrival: the player came to do something else. */
const PROMPT_DELAY_MS = 2 * 60 * 1000

interface Sessions {
  count: number
  /** when the app was last opened (ms) */
  last: number
  asked: boolean
}

function readSessions(storage: Storage): Sessions {
  const stored = JSON.parse(storage.getItem(SESSIONS_KEY) ?? '{}') as Partial<Sessions> | null
  return {
    count: Number(stored?.count) || 0,
    last: Number(stored?.last) || 0,
    asked: stored?.asked === true,
  }
}

/** Counts this visit; true when the prompt is due (from the tenth session, until it was shown). */
export function countSession(storage: Storage, now = Date.now()): boolean {
  try {
    const sessions = readSessions(storage)
    if (sessions.asked) return false
    if (now - sessions.last >= SESSION_GAP_MS) sessions.count += 1
    sessions.last = now
    storage.setItem(SESSIONS_KEY, JSON.stringify(sessions))
    return sessions.count >= PROMPT_SESSION
  } catch {
    // storage blocked or unreadable: never ask rather than ask every time
    return false
  }
}

/** Remembers that the prompt was shown; false when that can't be stored (then don't show it). */
function markAsked(storage: Storage): boolean {
  try {
    storage.setItem(SESSIONS_KEY, JSON.stringify({ ...readSessions(storage), asked: true }))
    return true
  } catch {
    return false
  }
}

function isBusy(): boolean {
  return Settings.songPlaying || anyDialogOpen() || notificationState.visible
}

export function scheduleFeedbackPrompt(storage: Storage = localStorage): void {
  if (!countSession(storage)) return
  const ask = () => {
    if (isBusy() || document.visibilityState === 'hidden') {
      setTimeout(ask, PROMPT_DELAY_MS)
      return
    }
    if (!markAsked(storage)) return
    showNotification('You have opened SereneTab ten times now. How is it going?', 'info', {
      label: 'Tell us',
      run: () => void openDialog(DIALOGS.COPYRIGHT),
    })
  }
  setTimeout(ask, PROMPT_DELAY_MS)
}
