import { reactive } from 'vue'

/**
 * The score view (`Settings.scoreView`): several tracks stacked per system with shared bar
 * widths. Which tracks it shows and in which order is per song and not saved: `trackIds` null
 * means all of them, `order` null means song order (top to bottom). The edited track is always
 * shown (`scoreTrackIds` in `services/editor/scoreLayout.ts`).
 */
export const scoreViewState = reactive({
  trackIds: null as number[] | null,
  order: null as number[] | null,
})

/** Top and bottom of each system of the last score layout, in row-group coordinates (print pages). */
export const scoreSystems: Array<{ top: number; bottom: number }> = []

export function resetScoreTracks(): void {
  scoreViewState.trackIds = null
  scoreViewState.order = null
}

/** Every track id `0..count-1` in the score's top-to-bottom order (unknown or missing ids fixed up). */
export function orderedTrackIds(count: number): number[] {
  const order = (scoreViewState.order ?? []).filter((id) => id >= 0 && id < count)
  const seen = new Set(order)
  for (let id = 0; id < count; id += 1) if (!seen.has(id)) order.push(id)
  return [...new Set(order)]
}
