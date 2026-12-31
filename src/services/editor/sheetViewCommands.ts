import Song from '../../stores/song'
import Settings, { type ScoreSpacing } from '../../stores/settingsState'
import { orderedTrackIds, scoreViewState } from '../../stores/scoreViewState'
import { classicalNotation } from '../notation/classicalNotationAdapter'
import { redrawTrack } from './layoutInvalidation'
import { isDrumLayout } from './measureLayoutEngine'
import { scoreViewShown, setScoreView } from './scoreViewCommands'

/**
 * The sheet view panel's commands (`components/toolbar/SheetViewPanel.vue`, a lazy chunk):
 * notation mode, which tracks the score shows, their order and spacing. View only, no undo.
 */

/** How the notes are written: tab only, or tab with a standard notation staff under it. */
export type NotationMode = 'tab' | 'both'

export function notationMode(): NotationMode {
  return Settings.vexFlowIsActive ? 'both' : 'tab'
}

/** Standard notation is drawn for one track at a time, so the score view shows tab only. */
export function notationModeAvailable(mode: NotationMode): boolean {
  return mode === 'tab' || !scoreViewShown()
}

export async function setNotationMode(mode: NotationMode): Promise<void> {
  if (mode === notationMode() || !notationModeAvailable(mode)) return
  await classicalNotation.toggleClassicalVisibility()
}

/** Shows exactly these tracks (and the edited one) in the score and turns it on. */
export function showScoreTracks(trackIds: number[]): void {
  const all = Song.measures.map((_, id) => id)
  const chosen = new Set(trackIds.filter((id) => id >= 0 && id < all.length))
  chosen.add(Song.currentTrackId)
  scoreViewState.trackIds = chosen.size === all.length ? null : [...chosen].sort((a, b) => a - b)
  if (!Settings.scoreView) void setScoreView(true)
  else redrawTrack(Song.currentTrackId, Song.currentVoiceId)
}

/** Quick choices in the score panel. */
export type ScorePreset = 'all' | 'noDrums' | 'drumsOnly'

export function scorePresetTracks(preset: ScorePreset): number[] {
  const all = Song.measures.map((_, id) => id)
  if (preset === 'noDrums') return all.filter((id) => !isDrumLayout(id))
  if (preset === 'drumsOnly') return all.filter((id) => isDrumLayout(id))
  return all
}

export function applyScorePreset(preset: ScorePreset): void {
  showScoreTracks(scorePresetTracks(preset))
}

/** Every track in the score's top-to-bottom order (shown or not). */
export function scoreTrackOrder(): number[] {
  return orderedTrackIds(Song.measures.length)
}

/** Moves a track one staff up (-1) or down (1) in the score; false at the top or bottom. */
export function moveScoreTrack(trackId: number, step: 1 | -1): boolean {
  return placeScoreTrack(trackId, scoreTrackOrder().indexOf(trackId) + step)
}

/** Moves a track to place `to` in the order; false when it is there already or `to` is outside. */
export function placeScoreTrack(trackId: number, to: number): boolean {
  const order = scoreTrackOrder()
  const from = order.indexOf(trackId)
  if (from < 0 || to < 0 || to >= order.length || to === from) return false
  order.splice(to, 0, ...order.splice(from, 1))
  scoreViewState.order = order.every((id, index) => id === index) ? null : order
  if (Settings.scoreView) redrawTrack(Song.currentTrackId, Song.currentVoiceId)
  return true
}

/** Back to song order. */
export function resetScoreOrder(): void {
  if (scoreViewState.order == null) return
  scoreViewState.order = null
  if (Settings.scoreView) redrawTrack(Song.currentTrackId, Song.currentVoiceId)
}

export function setScoreSpacing(spacing: ScoreSpacing): void {
  if (Settings.scoreSpacing === spacing) return
  Settings.scoreSpacing = spacing
  if (Settings.scoreView) redrawTrack(Song.currentTrackId, Song.currentVoiceId)
}
