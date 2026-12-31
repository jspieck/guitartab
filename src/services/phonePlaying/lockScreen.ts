import { watch } from 'vue'
import { playbackTransportState } from '../../stores/playbackTransportState'
import { songState } from '../../stores/songState'
import { markerSections, type MarkerSection } from '../../utils/markerSections'
import playback from '../playback'
import { goToBar } from '../phoneTransport'

/** Into a section by more than a bar, "previous" goes to its start first, like a music player. */
export function sectionStep(
  sections: readonly MarkerSection[],
  bar: number,
  bars: number,
  direction: -1 | 1,
): number {
  if (sections.length === 0) return Math.min(bars - 1, Math.max(0, bar + direction * 4))
  const starts = [...new Set([0, ...sections.map((section) => section.startBlock)])]
  if (direction > 0) return starts.find((start) => start > bar) ?? bar
  return starts.filter((start) => start < bar).at(-1) ?? 0
}

/** Ten silent seconds (8 kHz, 8 bit): browsers only show controls for a media element over 5 s. */
export function silentWav(seconds = 10, rate = 8000): Blob {
  const samples = seconds * rate
  const bytes = new Uint8Array(44 + samples).fill(128)
  const view = new DataView(bytes.buffer)
  const text = (at: number, value: string) =>
    [...value].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)))
  text(0, 'RIFF')
  view.setUint32(4, 36 + samples, true)
  text(8, 'WAVEfmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, rate, true)
  view.setUint32(28, rate, true)
  view.setUint16(32, 1, true)
  view.setUint16(34, 8, true)
  text(36, 'data')
  view.setUint32(40, samples, true)
  return new Blob([bytes], { type: 'audio/wav' })
}

/**
 * Title, play/pause and previous/next section on the lock screen, in the notification and on
 * headphone buttons. The song sounds through Web Audio, which phones don't count as media, so a
 * silent media element plays along with it.
 */
export function startLockScreenControls(): () => void {
  if (!('mediaSession' in navigator) || typeof MediaMetadata === 'undefined') return () => {}
  const session = navigator.mediaSession
  let silence: HTMLAudioElement | null = null
  let url = ''

  const setPlaying = (playing: boolean) => {
    if (playbackTransportState.isPlaying !== playing) playback.togglePlayback()
  }
  const step = (direction: -1 | 1) => () => {
    const bar = playbackTransportState.isPlaying
      ? playback.songPosition().blockId
      : playback.playPosition.block
    goToBar(sectionStep(markerSections(songState.measureMeta), bar, songState.measureMeta.length, direction))
  }
  const actions: [MediaSessionAction, () => void][] = [
    ['play', () => setPlaying(true)],
    ['pause', () => setPlaying(false)],
    ['previoustrack', step(-1)],
    ['nexttrack', step(1)],
  ]
  const setActions = (on: boolean) => {
    for (const [action, run] of actions) {
      try {
        session.setActionHandler(action, on ? run : null)
      } catch {
        // this browser doesn't know the action
      }
    }
  }
  const startSilence = () => {
    if (silence == null) {
      url = URL.createObjectURL(silentWav())
      silence = new Audio(url)
      silence.loop = true
      // A call or unplugged headphones pause the element: the song stops with it.
      silence.addEventListener('pause', () => setPlaying(false))
      setActions(true)
    }
    // Refused (no touch yet): the song plays on without the controls.
    void silence.play()?.catch(() => {})
  }

  const stopPlayState = watch(
    () => playbackTransportState.isPlaying,
    (playing) => {
      if (playing) startSilence()
      else silence?.pause()
      if (silence != null) session.playbackState = playing ? 'playing' : 'paused'
    },
    { immediate: true },
  )
  const stopMetadata = watch(
    () => [
      songState.songDescription?.title || 'Untitled',
      songState.songDescription?.artist || songState.songDescription?.author || '',
      songState.tracks[songState.currentTrackId]?.name || '',
    ],
    ([title, artist, album]) => {
      session.metadata = new MediaMetadata({
        title,
        artist,
        album,
        artwork: [{ src: new URL('/icons/apple-touch-icon.png', location.href).href }],
      })
    },
    { immediate: true },
  )
  return () => {
    stopPlayState()
    stopMetadata()
    setActions(false)
    session.metadata = null
    session.playbackState = 'none'
    silence?.pause()
    silence = null
    if (url) URL.revokeObjectURL(url)
  }
}
