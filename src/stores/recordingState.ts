import { reactive } from 'vue'
import type { PlayedBar } from '../services/playback/playOrder'
import type { TimeAnchor } from '../utils/audioTimeMap'

/**
 * The part of playing along with a recording (Big win 27) that startup code needs: the
 * song's link to its recording (saved in the .gt practice part and remembered per song) and
 * the scheduler's hook. The audio, the waveform, syncing and the dialog are the lazy
 * `recording` chunk, which installs the hook while a recording drives the clock.
 */

/** A song's recording: the file is found again by its hash in this browser's storage. */
export interface RecordingLink {
  name: string
  /** SHA-256 of the file, hex */
  hash: string
  size: number
  /** seconds */
  duration: number
  /** the time map: [bar in playing order, seconds into the recording] */
  anchors: TimeAnchor[]
  /** 0…1 */
  volume: number
  /** the song's own tracks, 0…1 */
  songVolume: number
  /** the recording plays with the song and sets its tempo */
  enabled: boolean
  /** silent, but it still sets the tempo (the sequencer's M) */
  muted?: boolean
  /** heard without the tracks that aren't soloed (the sequencer's S) */
  solo?: boolean
}

export const recordingLink = reactive({ current: null as RecordingLink | null })

/** Where the scheduler is, for the recording: now, or a bar starting ahead. */
export interface ClockBar {
  /** audio clock (seconds) */
  time: number
  bar: PlayedBar
  /** whole notes into the bar */
  whole: number
}

/** A recording driving the song clock. */
export interface RecordingClock {
  /** playback starts (the song may have changed since the last time) */
  begin(): void
  /** the tempo a bar plays at to follow the recording (at speed 1) */
  tempo(bar: PlayedBar): number
  /** every scheduler tick: the clock now and the bars that start within the look-ahead */
  follow(now: ClockBar, rate: number, ahead: readonly ClockBar[]): void
  stop(): void
}

/** Not reactive: read by the scheduler every tick. */
export const recordingHooks = { clock: null as RecordingClock | null }
