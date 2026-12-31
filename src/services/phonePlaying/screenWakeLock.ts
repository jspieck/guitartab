import { watch } from 'vue'
import { playbackTransportState } from '../../stores/playbackTransportState'

/** The installed TypeScript's DOM types don't have the Screen Wake Lock API yet. */
interface ScreenLock {
  readonly released: boolean
  release(): Promise<void>
}
type WakeLockNavigator = { wakeLock?: { request(type: 'screen'): Promise<ScreenLock> } }

/**
 * Keeps the screen on while the song plays. The browser drops the lock whenever the page is
 * hidden, and may refuse it (battery saver, or before the first touch): it is asked for again
 * when the page comes back and on the next touch.
 */
export function startScreenWakeLock(): () => void {
  const { wakeLock } = navigator as WakeLockNavigator
  if (wakeLock == null) return () => {}
  let lock: ScreenLock | null = null
  let asking = false

  const sync = async () => {
    const wanted = playbackTransportState.isPlaying && document.visibilityState === 'visible'
    if (!wanted) {
      const held = lock
      lock = null
      await held?.release().catch(() => {})
      return
    }
    if (asking || (lock != null && !lock.released)) return
    asking = true
    try {
      lock = await wakeLock.request('screen')
    } catch {
      lock = null
      return
    } finally {
      asking = false
    }
    // Paused while the browser was still answering.
    if (!playbackTransportState.isPlaying) void sync()
  }
  const onEvent = () => void sync()

  const stopWatching = watch(() => playbackTransportState.isPlaying, onEvent, { immediate: true })
  document.addEventListener('visibilitychange', onEvent)
  document.addEventListener('pointerdown', onEvent, true)
  return () => {
    stopWatching()
    document.removeEventListener('visibilitychange', onEvent)
    document.removeEventListener('pointerdown', onEvent, true)
    void lock?.release().catch(() => {})
    lock = null
  }
}
