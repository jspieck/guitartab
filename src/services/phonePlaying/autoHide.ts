import { watch } from 'vue'
import { dialogState } from '../../stores/dialogState'
import { firstRunHintState } from '../../stores/firstRunHintState'
import { layoutModeState } from '../../stores/layoutModeState'
import { phoneShellState } from '../../stores/phoneShellState'
import { playbackTransportState } from '../../stores/playbackTransportState'
import { noteMenuState } from '../../stores/toolbarUiState'

/** The bars go this long after Play or the last touch. */
export const HIDE_AFTER_MS = 3000

/** The song plays and nothing but the tab is in use. */
function onlyReading(): boolean {
  return (
    playbackTransportState.isPlaying &&
    layoutModeState.compact &&
    !layoutModeState.editing &&
    phoneShellState.sheet == null &&
    dialogState.windows.length === 0 &&
    !noteMenuState.open &&
    !firstRunHintState.open
  )
}

/** Someone moves through the bars with a keyboard: hiding them would lose their place. */
function keyboardInBars(): boolean {
  const focused = document.activeElement
  return focused?.closest('.phone-ui') != null && focused.matches(':focus-visible')
}

/**
 * While the song plays the phone's bars get out of the way (`layoutModeState.reading`). A tap on
 * the tab brings them back (compactLayout.ts), as do a key, a mouse and the end of playing.
 */
export function startAutoHide(): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined

  const arm = () => {
    clearTimeout(timer)
    if (!onlyReading()) return
    timer = setTimeout(() => {
      if (keyboardInBars()) arm()
      else layoutModeState.reading = true
    }, HIDE_AFTER_MS)
  }
  const show = () => {
    layoutModeState.reading = false
    arm()
  }
  // A finger that scrolls the music or drags along the neck must not bring them back.
  const onPointerDown = () => {
    if (!layoutModeState.reading) arm()
  }
  const onPointerMove = (event: PointerEvent) => {
    if (event.pointerType === 'mouse') show()
  }

  const stopWatching = watch(onlyReading, show, { immediate: true })
  // Brought back by a tap on the tab: they go again after a while.
  const stopTaps = watch(
    () => layoutModeState.reading,
    (reading) => !reading && arm(),
    { flush: 'sync' },
  )
  document.addEventListener('pointerdown', onPointerDown, true)
  document.addEventListener('pointermove', onPointerMove, true)
  document.addEventListener('keydown', show, true)
  return () => {
    clearTimeout(timer)
    stopWatching()
    stopTaps()
    document.removeEventListener('pointerdown', onPointerDown, true)
    document.removeEventListener('pointermove', onPointerMove, true)
    document.removeEventListener('keydown', show, true)
    layoutModeState.reading = false
  }
}
