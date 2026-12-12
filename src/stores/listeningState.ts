import { reactive, watch } from 'vue'
import type { ScoreSummary } from '../utils/performanceScore'

/**
 * Listening (Big win 37): the settings (persisted per browser) and what the session shows
 * while it runs. Part of the lazy `listening` chunk (vite.config.ts); the tab's marks and the
 * scheduler's hooks are `listeningMarksState.ts`, which startup code needs.
 */

export type ListenInput = 'microphone' | 'midi'
/** play: scored while the song plays; wait: the cursor waits on each beat until it is played */
export type ListenMode = 'play' | 'wait'

export interface ListeningSettings {
  input: ListenInput
  mode: ListenMode
  /** microphone round trip measured by the latency test (ms); null: not measured */
  latencyMs: number | null
  /** playback leaves the shown track out while playing along */
  muteOwnPart: boolean
  /** the speed trainer goes by the score of each pass */
  trainer: boolean
  /** a pass at least this good (0…1) speeds up */
  targetAccuracy: number
}

export interface PassResult {
  pass: number
  summary: ScoreSummary
  /** practice speed during the pass */
  rate: number
  sections: { text: string; summary: ScoreSummary }[]
}

const STORAGE_KEY = 'guitartab:listening'

const DEFAULTS: ListeningSettings = {
  input: 'microphone',
  mode: 'play',
  latencyMs: null,
  muteOwnPart: true,
  trainer: false,
  targetAccuracy: 0.9,
}

function readStored(): ListeningSettings {
  try {
    const stored = JSON.parse(
      localStorage.getItem(STORAGE_KEY) ?? 'null',
    ) as Partial<ListeningSettings> | null
    if (stored == null || typeof stored !== 'object') return { ...DEFAULTS }
    const latency = Number(stored.latencyMs)
    const target = Number(stored.targetAccuracy)
    return {
      input: stored.input === 'midi' ? 'midi' : 'microphone',
      mode: stored.mode === 'wait' ? 'wait' : 'play',
      latencyMs:
        stored.latencyMs != null && Number.isFinite(latency) && latency >= 0 && latency < 1000
          ? latency
          : null,
      muteOwnPart: stored.muteOwnPart !== false,
      trainer: stored.trainer === true,
      targetAccuracy: Number.isFinite(target) && target > 0 && target <= 1 ? target : DEFAULTS.targetAccuracy,
    }
  } catch {
    return { ...DEFAULTS }
  }
}

export const listeningState = reactive({
  settings: typeof localStorage === 'undefined' ? { ...DEFAULTS } : readStored(),
  /** the input is open and the session is scoring (or waiting) */
  active: false,
  starting: false,
  /** why the input isn't available */
  error: '',
  /** microphone level, 0…1 */
  level: 0,
  /** the last thing heard, e.g. "A2" or "chord: A C E" */
  heard: '',
  /** play-along: the pass being played (1-based) and its score so far */
  pass: 0,
  current: null as ScoreSummary | null,
  /** latest first */
  passes: [] as PassResult[],
  calibrating: false,
  calibrationMessage: '',
  /** wait mode: what to play now and how far it got */
  wait: { target: '', done: 0, firstTry: 0, finished: false },
})

watch(
  () => listeningState.settings,
  (settings) => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(settings))
    } catch {
      // storage unavailable: the settings last for this session
    }
  },
  { deep: true },
)
