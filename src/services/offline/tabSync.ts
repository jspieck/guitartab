import { readOnlyState, setReadOnly, type ReadOnlyReason } from '../../stores/readOnlyState'
import { showNotification } from '../../stores/notificationState'

/**
 * Two tabs on one song (Big win 22). Both would write drafts and the newer would bury the
 * other's edits, so the tab that opens a song another tab already has becomes read-only, with
 * "Edit here" to move the editing over (the other tab hands over its current state and becomes
 * read-only itself).
 *
 * "The same song" is by content: every tab remembers the hashes of the song it loaded and of
 * each draft it wrote since (`autosaveHooks.onSnapshot`), so a tab that restores another tab's
 * draft, or opens the same file or library song, is recognised. Messages go over a
 * BroadcastChannel (same browser, same site); a tab that closes sends its last state, so the
 * read-only tab can carry on from there.
 */

export type TabMessage =
  /** a tab opened a song with this content */
  | { type: 'opened'; from: string; key: string }
  /** to the newcomer: this song is being edited in tab `from` */
  | { type: 'editing'; from: string; to: string; title: string }
  /** a read-only tab wants to edit: the editing tab hands over */
  | { type: 'take'; from: string; keys: string[] }
  /** the editing tab's answer to `take`: its current song */
  | { type: 'handed'; from: string; to: string; keys: string[]; song: string }
  /** the editing tab closes; its last state */
  | { type: 'closed'; from: string; keys: string[]; song: string }
  /** playback started in tab `from`, whatever its song: the others stop */
  | { type: 'playing'; from: string }

export interface ChannelLike {
  postMessage(message: TabMessage): void
  onmessage: ((event: { data: TabMessage }) => void) | null
  close(): void
}

export interface TabSyncSong {
  /** the song content (`serializeSongContent`) */
  content(): string
  /** the .gt text to hand over (content + practice part) */
  document(): string
  title(): string
  /** loads a handed-over .gt text as unsaved changes */
  load(document: string): void
  /** stops this tab's playback; whether it was playing (or about to) */
  stopPlaying(): boolean
}

/** The tab's read-only mode (the store; tests give each simulated tab its own). */
export interface ReadOnlyMode {
  reason(): ReadOnlyReason | null
  set(reason: ReadOnlyReason | null, title?: string, onLeave?: () => void): void
}

const storeMode: ReadOnlyMode = {
  reason: () => readOnlyState.reason,
  set: (reason, title, onLeave) => setReadOnly(reason, title, onLeave ?? null),
}

const MAX_KEYS = 30

/** A short content hash (cyrb53): equal songs, equal keys. */
export function songKey(content: string): string {
  let h1 = 0xdeadbeef
  let h2 = 0x41c6ce57
  for (let i = 0; i < content.length; i += 1) {
    const code = content.charCodeAt(i)
    h1 = Math.imul(h1 ^ code, 2654435761)
    h2 = Math.imul(h2 ^ code, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36)
}

/** The song part of a .gt text (before a practice part). */
function songPart(document: string): string {
  return document.split('%%%').slice(0, 6).join('%%%')
}

export class TabSync {
  readonly id: string
  /** hashes of this tab's song: as loaded and every draft since (newest last) */
  private keys: string[] = []
  /** the last state of an editing tab that closed */
  private leftBehind: { song: string; keys: string[] } | null = null

  constructor(
    private readonly channel: ChannelLike,
    private readonly song: TabSyncSong,
    id = Math.random().toString(36).slice(2),
    private readonly mode: ReadOnlyMode = storeMode,
  ) {
    this.id = id
    channel.onmessage = (event) => this.receive(event.data)
  }

  get editing(): boolean {
    return this.mode.reason() == null
  }

  /** A song was opened in this tab. */
  songLoaded(): void {
    if (this.mode.reason() === 'other-tab') this.mode.set(null)
    this.leftBehind = null
    const key = songKey(this.song.content())
    this.keys = [key]
    this.channel.postMessage({ type: 'opened', from: this.id, key })
  }

  /** A draft of this tab's song was written (or, with `isKey`, a hash this song had elsewhere). */
  snapshot(content: string, isKey = false): void {
    const key = isKey ? content : songKey(content)
    if (this.keys.includes(key)) return
    this.keys.push(key)
    if (this.keys.length > MAX_KEYS) this.keys.shift()
  }

  /** "Edit here": the editing tab (if still open) hands over and becomes read-only. */
  takeOver(): void {
    this.mode.set(null)
    const leftBehind = this.leftBehind
    this.leftBehind = null
    if (leftBehind != null) this.carryOn(leftBehind.song, leftBehind.keys)
    this.channel.postMessage({ type: 'take', from: this.id, keys: [...this.keys] })
  }

  /**
   * Playback started here: only one tab sounds at a time. Each tab limits only its own sound, so
   * two together can clip.
   */
  playing(): void {
    this.channel.postMessage({ type: 'playing', from: this.id })
  }

  /** The page is closing: a read-only tab may carry on from this state. */
  closing(): void {
    if (!this.editing || this.keys.length === 0) return
    this.snapshot(this.song.content())
    this.channel.postMessage({
      type: 'closed',
      from: this.id,
      keys: [...this.keys],
      song: this.song.document(),
    })
  }

  close(): void {
    this.channel.onmessage = null
    this.channel.close()
  }

  private sharesSong(keys: readonly string[]): boolean {
    return keys.some((key) => this.keys.includes(key))
  }

  private becomeReadOnly(title: string): void {
    this.mode.set('other-tab', title, () => this.takeOver())
  }

  /** Loads another tab's state when it differs from this tab's song. */
  private carryOn(document: string, keys: readonly string[]): void {
    const key = songKey(songPart(document))
    if (key !== songKey(this.song.content())) this.song.load(document)
    // loading reset the keys to the loaded song: it is the other tab's song, so take its history
    for (const known of [...keys, key]) this.snapshot(known, true)
  }

  /** Another tab wants to edit this song: it gets the current state, this tab becomes read-only. */
  private handOver(to: string, keys: readonly string[]): void {
    if (!this.editing || !this.sharesSong(keys)) return
    this.snapshot(this.song.content())
    this.channel.postMessage({
      type: 'handed',
      from: this.id,
      to: to,
      keys: [...this.keys],
      song: this.song.document(),
    })
    this.becomeReadOnly(this.song.title())
    showNotification('You went on editing this song in another tab, so this tab is read-only now.')
  }

  private receive(message: TabMessage): void {
    switch (message.type) {
      case 'opened':
        if (this.editing && this.keys.includes(message.key))
          this.channel.postMessage({
            type: 'editing',
            from: this.id,
            to: message.from,
            title: this.song.title(),
          })
        return
      case 'editing':
        if (message.to === this.id && this.editing) this.becomeReadOnly(message.title)
        return
      case 'take':
        this.handOver(message.from, message.keys)
        return
      case 'handed':
        if (message.to !== this.id) return
        this.carryOn(message.song, message.keys)
        showNotification('You edit the song here now; the other tab is read-only.')
        return
      case 'closed':
        if (this.mode.reason() !== 'other-tab' || !this.sharesSong(message.keys)) return
        this.leftBehind = { song: message.song, keys: message.keys }
        showNotification('The tab that was editing this song was closed.', 'info', {
          label: 'Edit here',
          run: () => this.takeOver(),
        })
        return
      case 'playing':
        if (this.song.stopPlaying())
          showNotification('Playback stopped here because another tab started playing.')
        return
      default:
    }
  }
}
