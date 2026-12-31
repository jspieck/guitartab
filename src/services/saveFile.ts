import { layoutModeState } from '../stores/layoutModeState'
import { showNotification } from '../stores/notificationState'
import Song from '../stores/song'

/**
 * Hands a finished file to the user: the system share sheet on phones (send it to a chat, a
 * cloud folder, another app), a download everywhere else and whenever sharing isn't possible.
 */
export type SaveResult = 'shared' | 'downloaded' | 'cancelled'

/** The song's title as a file name without extension ("song" when it has none). */
export function songFileBase(): string {
  const title = Song.songDescription.title.replace(/[\\/:*?"<>|]+/g, '').trim()
  return title && title !== '[Title]' ? title : 'song'
}

/** The phone layout on a touch device; a narrow desktop window or `?layout=compact` downloads. */
function onPhone(): boolean {
  return (
    layoutModeState.compact &&
    typeof matchMedia === 'function' &&
    matchMedia('(pointer: coarse)').matches &&
    typeof navigator.share === 'function' &&
    typeof navigator.canShare === 'function'
  )
}

export function downloadFile(file: File): void {
  const url = URL.createObjectURL(file)
  const link = document.createElement('a')
  link.href = url
  link.download = file.name
  document.body.appendChild(link)
  link.click()
  link.remove()
  // Revoking right away can cancel the download in some browsers.
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

function errorName(error: unknown): string {
  return (error as { name?: string } | null)?.name ?? ''
}

/** The share sheet from the banner's button, for a file that is already downloaded. */
async function shareDownloaded(file: File): Promise<void> {
  try {
    await navigator.share({ files: [file] })
  } catch (error) {
    if (errorName(error) !== 'AbortError') showNotification(`This browser can't share ${file.name}.`, 'error')
  }
}

export async function saveFile(data: BlobPart, fileName: string, type: string): Promise<SaveResult> {
  const file = new File([data], fileName, { type })
  if (!onPhone() || !navigator.canShare({ files: [file] })) {
    downloadFile(file)
    return 'downloaded'
  }
  // Browsers open the sheet only shortly after a tap; a long export (PDF) can miss that.
  // (TypeScript 4.9 doesn't know `userActivation`.)
  const { userActivation } = navigator as Navigator & { userActivation?: { isActive: boolean } }
  const tapExpired = userActivation?.isActive === false
  if (!tapExpired) {
    try {
      await navigator.share({ files: [file] })
      return 'shared'
    } catch (error) {
      // Closed without choosing: the user doesn't want the file.
      if (errorName(error) === 'AbortError') return 'cancelled'
      // Chrome shares only some file types (PDF, text, audio, no .gt or Guitar Pro) and says so
      // only here, not in canShare().
    }
  }
  downloadFile(file)
  showNotification(
    `${file.name} is in your downloads.`,
    'info',
    tapExpired ? { label: 'Share', run: () => void shareDownloaded(file) } : undefined,
  )
  return 'downloaded'
}
