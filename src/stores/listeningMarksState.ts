import { reactive } from 'vue'
import type { Verdict } from '../utils/performanceScore'

/**
 * The part of listening (Big win 37) the startup code needs: the marks on the tab and the
 * scheduler's hooks. Everything else (input, scoring, the dialog) is the lazy `listening`
 * chunk, which fills these in.
 */

/** A note's mark: how it was played, or the beat wait mode is waiting for. */
export interface BeatMark {
  verdict: Verdict | 'waiting' | 'retried'
  /** played minus expected, ms */
  offsetMs: number | null
  /** from the last pass, until this pass reaches it */
  stale?: boolean
}

export const listeningMarks = reactive({
  shown: false,
  /** by `track:voice:bar`, then beat */
  bars: {} as Record<string, Record<number, BeatMark>>,
})

type BeatHook = (blockId: number, beatId: number, time: number, sequenceIndex: number) => void

/** Nothing listens. */
export const noBeatHook: BeatHook = () => {}

/** Not reactive: read by the scheduler for every beat. */
export const listeningHooks = {
  /** a beat of the shown track and voice was scheduled to sound at `time` (audio clock) */
  beat: noBeatHook,
  /** listening runs the speed trainer (after scoring each pass) instead of the scheduler */
  trainer: false,
  /** the track the player plays themself: playback leaves it out */
  mutedTrack: -1,
}
