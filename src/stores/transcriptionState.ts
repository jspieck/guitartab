import { reactive } from 'vue'
import type { Meter } from '../services/transcription/beatMap'
import type { HeardNote } from '../services/transcription/noteExtraction'
import type { SplitStep } from '../services/transcription/separation'

/**
 * The "Song from audio" dialog's state (a trial, only in the dev server): the recording being
 * turned into a song, the notes heard in it, and where its beats are. The work is in
 * `services/transcription/transcriptionSession.ts`.
 */
export type TranscriptionPhase = 'empty' | 'decoding' | 'splitting' | 'listening' | 'ready' | 'creating'
export type TranscribedKind = 'guitar' | 'bass'
/** How many doubtful notes are kept. */
export type Sensitivity = 'few' | 'normal' | 'many'

/** One instrument alone, or a band to be split into its parts first. */
export type RecordingKind = 'solo' | 'band'
/** Which sounds of a band the guitar track is made from. */
export type GuitarSource = 'melody' | 'guitar'

export interface TranscribedPart {
  kind: TranscribedKind
  /** open strings, lowest first */
  tuning: number[]
  /** gets a track in the song */
  use: boolean
  /** kept raw; replaced as a whole */
  notes: readonly HeardNote[]
}

export const STANDARD_TUNINGS: Record<TranscribedKind, readonly number[]> = {
  guitar: [40, 45, 50, 55, 59, 64],
  bass: [28, 33, 38, 43],
}

export function newPart(kind: TranscribedKind): TranscribedPart {
  return { kind, tuning: [...STANDARD_TUNINGS[kind]], use: true, notes: [] }
}

export const transcriptionState = reactive({
  phase: 'empty' as TranscriptionPhase,
  /** 0…1 while splitting and listening */
  progress: 0,
  splitStep: 'downloading' as SplitStep,
  error: '',
  fileName: '',
  /** seconds */
  duration: 0,
  recording: 'solo' as RecordingKind,
  /** solo: the one instrument; band: bass and guitar */
  parts: [newPart('guitar')] as TranscribedPart[],
  guitarSource: 'melody' as GuitarSource,
  sensitivity: 'normal' as Sensitivity,
  /** all parts' notes in order, for finding the beat; kept raw, replaced as a whole */
  notes: [] as readonly HeardNote[],
  meter: { numerator: 4, denominator: 4 } as Meter,
  /** where the beats come from */
  beat: 'tapped' as 'tapped' | 'steady',
  /** the steady tempo (quarter notes per minute) */
  bpm: 120,
  /** the note (index) that starts a bar at the steady tempo */
  barNote: 0,
  /** the player's taps: seconds in the recording */
  taps: [] as number[],
  /** playing: the recording to tap along, or with clicks on the beats; or one part of it */
  playing: null as 'tapping' | 'checking' | 'part' | null,
  /** seconds */
  position: 0,
  /** the part (index) that is playing */
  playingPart: 0,
})
