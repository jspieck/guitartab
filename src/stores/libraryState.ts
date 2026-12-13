import { reactive } from 'vue'
import type { AccountUser } from '../types/backendApi'

/**
 * The account and the song library in the editor (Big win 48). Written by the lazy library
 * sync (`services/library/librarySync.ts`), read by the library dialog.
 */

export type LibrarySyncStatus =
  /** Nothing to do (no library song open, or all saved). */
  | 'idle'
  /** Edits waiting to be sent. */
  | 'pending'
  | 'saving'
  | 'saved'
  /** The server wasn't reached; the edits wait on this device and are sent later. */
  | 'offline'
  /** Edits wait for the user to sign in again. */
  | 'signed-out'
  | 'error'

export interface OpenLibrarySong {
  songId: string
  /** The server version the editor's copy is based on. */
  revision: number
  title: string
}

export const libraryState = reactive({
  /** The server answered whether someone is signed in. */
  checked: false,
  user: null as AccountUser | null,
  /** The server can send sign-in links (it has a mail server). */
  emailLinks: true,
  /** The library song shown in the editor; its edits are saved to the library. */
  open: null as OpenLibrarySong | null,
  status: 'idle' as LibrarySyncStatus,
  /** When the open song was last saved to the library (ms). */
  savedAt: 0,
  /** Songs with edits not yet on the server (this device). */
  pendingSongs: 0,
})
