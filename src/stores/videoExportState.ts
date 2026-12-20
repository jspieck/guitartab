import { reactive } from 'vue'

/**
 * The lesson video export (File → Export video, Big win 45): its options and how far a
 * running export got. Kept here, not in the dialog, so a render goes on and stays visible
 * when the dialog is closed and opened again.
 */

export type VideoExportPhase = 'idle' | 'waiting' | 'audio' | 'frames' | 'done' | 'failed'

export const videoExportState = reactive({
  range: 'song' as 'song' | 'loop',
  unrollRepeats: true,
  countIn: false,
  metronome: false,
  /** at the practice speed instead of as written */
  practiceSpeed: false,
  aspect: 'landscape' as 'landscape' | 'portrait',
  quality: '1080p' as '720p' | '1080p',
  container: 'mp4' as 'mp4' | 'webm',
  titleCard: true,
  /** the fretboard under the sheet (not for drum tracks) */
  dock: true,
  /** "Made with SereneTab" in a corner */
  watermark: true,
  phase: 'idle' as VideoExportPhase,
  /** 0…1 within the phase */
  progress: 0,
  /** the result or the error, for the dialog's status line */
  message: '',
})

export function videoExportRunning(): boolean {
  const { phase } = videoExportState
  return phase === 'waiting' || phase === 'audio' || phase === 'frames'
}
