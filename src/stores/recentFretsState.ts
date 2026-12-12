import { reactive } from 'vue'
import { withRecentFret } from '../utils/recentFrets'

/** Frets entered on the phone's note pad or neck, newest first (audit Big win 31). Not saved. */
export const recentFretsState = reactive({ frets: [] as number[] })

export function rememberFret(fret: number): void {
  recentFretsState.frets = withRecentFret(recentFretsState.frets, fret)
}
