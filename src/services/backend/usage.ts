import { watch } from 'vue'
import { dialogState } from '../../stores/dialogState'
import { sheetFitMode } from '../../stores/layoutModeState'
import Settings from '../../stores/settingsState'
import type { UsageEvent, UsagePayload } from '../../types/backendApi'
import { DIALOGS } from '../dialogs/dialogs'
import { backendEndpoint, postJson } from './backendUrl'

/**
 * Usage totals (Big win 36): tells the backend that the app was started, that Play was pressed
 * and which features were opened, each at most once per page load. The server only adds one to
 * a daily total; there is no cookie, no id and nothing stored in the browser, so nobody can be
 * recognised from it.
 *
 * Off unless the build sets VITE_USAGE_COUNTS=on: the privacy pages must name it first. A user
 * switches it off in About (`Settings.usageCounts`); a browser that asks not to be tracked
 * (Global Privacy Control, Do Not Track) is never counted.
 */

/** Features counted when their dialog opens; the other dialogs are part of ordinary editing. */
const FEATURE_DIALOGS = new Map<string, UsageEvent>([
  [DIALOGS.ARRANGE.id, 'arrange'],
  [DIALOGS.AUDIO_EXPORT.id, 'audio-export'],
  [DIALOGS.DRUM_GRID.id, 'drum-grid'],
  [DIALOGS.EXAMPLE_SONGS.id, 'examples'],
  [DIALOGS.JAM.id, 'jam'],
  [DIALOGS.LIBRARY.id, 'library'],
  [DIALOGS.LISTEN.id, 'listen'],
  [DIALOGS.MIXER.id, 'mixer'],
  [DIALOGS.PRACTICE.id, 'practice'],
  [DIALOGS.RECORDING.id, 'recording'],
  [DIALOGS.SHARE.id, 'share'],
  [DIALOGS.SONG_SHEET.id, 'song-sheet'],
  [DIALOGS.TUNER.id, 'tuner'],
  [DIALOGS.VIDEO_EXPORT.id, 'video-export'],
  [DIALOGS.WRITING.id, 'writing'],
])

/** Events wait this long for others, so a visit costs a few requests, not one per event. */
const BATCH_MS = 10_000

/** Whether this build counts at all (then About shows the switch). */
export function usageCountsAvailable(): boolean {
  return import.meta.env.VITE_USAGE_COUNTS === 'on' && backendEndpoint('usage') !== null
}

function asksNotToBeTracked(): boolean {
  const { globalPrivacyControl, doNotTrack } = navigator as Navigator & { globalPrivacyControl?: boolean }
  return globalPrivacyControl === true || doNotTrack === '1'
}

/** Starts counting; returns a function that stops it (for tests). */
export function startUsageCounts(): () => void {
  const url = backendEndpoint('usage')
  if (!usageCountsAvailable() || url === null || asksNotToBeTracked()) return () => {}

  const counted = new Set<UsageEvent>()
  let waiting: UsageEvent[] = []
  let timer: ReturnType<typeof setTimeout> | null = null

  const send = () => {
    if (timer !== null) clearTimeout(timer)
    timer = null
    const payload: UsagePayload = { events: waiting }
    waiting = []
    // a failed request is not repeated: totals only need to be roughly right
    if (payload.events.length > 0 && Settings.usageCounts) void postJson(url, payload)
  }
  const count = (event: UsageEvent) => {
    if (counted.has(event) || !Settings.usageCounts) return
    counted.add(event)
    waiting.push(event)
    timer ??= setTimeout(send, BATCH_MS)
  }

  const stopWatching = [
    watch(
      () => dialogState.windows.map((window) => window.id),
      (ids) => {
        for (const id of ids) {
          const feature = FEATURE_DIALOGS.get(id)
          if (feature) count(feature)
        }
      },
      { immediate: true },
    ),
    watch(
      () => Settings.songPlaying,
      (playing) => {
        if (playing) count('play')
      },
      { immediate: true },
    ),
  ]
  const sendWhenHidden = () => {
    if (document.visibilityState === 'hidden') send()
  }
  document.addEventListener('visibilitychange', sendWhenHidden)

  count('start')
  if (sheetFitMode() === 'compact') count('phone')

  return () => {
    for (const stop of stopWatching) stop()
    document.removeEventListener('visibilitychange', sendWhenHidden)
    if (timer !== null) clearTimeout(timer)
  }
}
