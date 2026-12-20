import { reactive } from 'vue'

/**
 * The recording dialog's state (Big win 27), in the lazy `recording` chunk: whether the
 * linked recording is loaded, its waveform, tapping along, the playhead on the waveform.
 * The link itself (saved with the song) is `stores/recordingState.ts`.
 */
export type RecordingStatus = 'none' | 'loading' | 'ready' | 'missing' | 'error'

export const recordingSession = reactive({
  status: 'none' as RecordingStatus,
  /** what went wrong, or what is going on */
  message: '',
  /** peak level per 1/200 s (`utils/waveform.ts`); kept raw */
  peaks: null as Float32Array | null,
  /** bump when the bar lines move (the waveform redraws) */
  mapVersion: 0,
  tapping: false,
  taps: [] as number[],
  /** bar (play order index) and beat the next tap counts as */
  tapBar: 0,
  tapBeat: 0,
  /** the bar line selected for nudging (play order index) */
  selectedBar: 0,
  /** where the recording plays now (seconds), null when it doesn't */
  playhead: null as number | null,
})
