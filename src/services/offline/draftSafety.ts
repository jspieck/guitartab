import { showNotification } from '../../stores/notificationState'
import { typedEventBus } from '../../utils/typedEventBus'
import { exportSongAs } from '../../utils/exportFormats'
import { confirmReplaceUnsavedSong, isSongDirty, listDrafts, type AutosaveSnapshot } from '../songAutosave'
import { openSongFile } from '../songImport'
import { showUserError } from '../userNotifications'

/**
 * Keeping the drafts (Big win 22): a warning in private windows, "Download all drafts" as one
 * zip, and files opened from the operating system (File Handling API of the installed app).
 * Asking for persistent storage is in `songAutosave.ts` (after the first draft is written).
 */

interface StorageProbe {
  userAgent: string
  quota: () => Promise<number | undefined>
  heapLimit: number | undefined
  hasServiceWorker: boolean
  directory: (() => Promise<unknown>) | undefined
}

function browserProbe(): StorageProbe {
  const memory = (performance as Performance & { memory?: { jsHeapSizeLimit?: number } }).memory
  return {
    userAgent: navigator.userAgent,
    quota: async () => (await navigator.storage?.estimate?.())?.quota,
    heapLimit: memory?.jsHeapSizeLimit,
    hasServiceWorker: 'serviceWorker' in navigator,
    directory: navigator.storage?.getDirectory ? () => navigator.storage.getDirectory() : undefined,
  }
}

/** Chromium quotas below this can be private windows (see below). */
const PRIVATE_QUOTA_CAP = 4e9

/**
 * Best guess whether this is a private (incognito) window, whose storage is deleted when it
 * closes. Browsers don't say; these are the known tells, each false when unsure:
 * Chromium gives a private window a memory-sized quota, below twice the JS heap limit (a normal
 * one gets a share of the disk); the 4 GB cap keeps small disks and embedded Chromiums (the
 * Claude app's browser pane had 5.8 GB) from being taken for private. Firefox has no service
 * workers there; Safari refuses the origin's private file system.
 */
export async function looksLikePrivateWindow(probe: StorageProbe = browserProbe()): Promise<boolean> {
  try {
    const agent = probe.userAgent
    if (/Firefox\//.test(agent)) return !probe.hasServiceWorker
    if (/Safari\//.test(agent) && !/Chrome\/|Chromium\//.test(agent)) {
      if (!probe.directory) return false
      return await probe.directory().then(
        () => false,
        () => true,
      )
    }
    const quota = await probe.quota()
    if (quota == null || probe.heapLimit == null) return false
    return quota < Math.min(probe.heapLimit * 2, PRIVATE_QUOTA_CAP)
  } catch {
    return false
  }
}

let privateWarningShown = false

/** On the first unsaved edit in a private window: a banner with "Save as .gt". */
export function warnInPrivateWindow(isPrivate: () => Promise<boolean> = looksLikePrivateWindow): void {
  // automated browsers (e2e) run in throwaway profiles: the banner would cover every test's notices
  if (navigator.webdriver) return
  let checked: Promise<boolean> | null = null
  const onChange = () => {
    if (privateWarningShown || !isSongDirty()) return
    checked ??= isPrivate()
    void checked.then((isPrivateWindow) => {
      if (!isPrivateWindow || privateWarningShown) return
      privateWarningShown = true
      typedEventBus.off('song-data-changed', onChange)
      showNotification(
        'This is a private window: your drafts are deleted when it closes. Save the song as a file to keep it.',
        'info',
        { label: 'Save as .gt', run: () => exportSongAs('gt') },
      )
    })
  }
  typedEventBus.on('song-data-changed', onChange)
}

/** A file name without characters file systems refuse, at most 60 characters. */
export function safeFileName(title: string): string {
  const cleaned = title
    // eslint-disable-next-line no-control-regex
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return cleaned.slice(0, 60).trim() || 'Untitled'
}

/** The zip's file names: date, time and title, unique. */
export function draftFileNames(drafts: readonly Pick<AutosaveSnapshot, 'savedAt' | 'title'>[]): string[] {
  const used = new Set<string>()
  return drafts.map((draft) => {
    const date = new Date(draft.savedAt)
    const pad = (value: number) => String(value).padStart(2, '0')
    const stamp = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}.${pad(date.getMinutes())}.${pad(date.getSeconds())}`
    const base = `${stamp} ${safeFileName(draft.title)}`
    let name = `${base}.gt`
    for (let n = 2; used.has(name); n += 1) name = `${base} (${n}).gt`
    used.add(name)
    return name
  })
}

/** Every kept draft as `.gt` files in one zip ("SereneTab drafts <date>.zip"). */
export async function downloadAllDrafts(): Promise<number> {
  const drafts = await listDrafts()
  if (drafts.length === 0) return 0
  const { buildStoredZip } = await import('../gpxWriter')
  const names = draftFileNames(drafts)
  // a draft's bytes are a .gt file already (compressed song + practice part)
  const zip = buildStoredZip(Object.fromEntries(drafts.map((draft, index) => [names[index], draft.bytes])))
  const url = URL.createObjectURL(new Blob([zip], { type: 'application/zip' }))
  const link = document.createElement('a')
  link.href = url
  link.download = `SereneTab drafts ${new Date().toISOString().slice(0, 10)}.zip`
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
  return drafts.length
}

interface LaunchParams {
  files?: readonly { getFile(): Promise<File> }[]
}

/**
 * The installed app opens Guitar Pro, MusicXML, MIDI and .gt files from the operating system
 * (`file_handlers` in manifest.webmanifest). The first file is opened like one from the file picker.
 */
export function openLaunchedFiles(): void {
  const queue = (
    window as Window & { launchQueue?: { setConsumer(consumer: (params: LaunchParams) => void): void } }
  ).launchQueue
  queue?.setConsumer((params) => {
    const handle = params.files?.[0]
    if (handle == null) return
    void handle
      .getFile()
      .then((file) => {
        if (!confirmReplaceUnsavedSong(file.name)) return
        const transfer = new DataTransfer()
        transfer.items.add(file)
        openSongFile(transfer.files)
      })
      .catch(() => showUserError("Couldn't read the file the system passed to SereneTab."))
  })
}
