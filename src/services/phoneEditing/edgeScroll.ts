import type { Point } from '../touchGestures'

/** This close to the tab's upper or lower edge a dragging finger scrolls it (px)… */
export const EDGE_PX = 56
/** …by at most this much per frame. */
const MAX_STEP_PX = 12

/** How far to scroll in this frame for a finger at `y`; negative is up. */
export function edgeScrollStep(y: number, top: number, bottom: number): number {
  const over = y < top + EDGE_PX ? y - (top + EDGE_PX) : Math.max(0, y - (bottom - EDGE_PX))
  return Math.max(-1, Math.min(1, over / EDGE_PX)) * MAX_STEP_PX
}

/**
 * Scrolls the tab while a finger drags near its edge. `scrolled` runs after each step: the
 * finger stands still then, but another beat is under it.
 */
export function startEdgeScroll(
  container: HTMLElement,
  finger: () => Point,
  scrolled: () => void,
): () => void {
  let frame = requestAnimationFrame(step)
  function step(): void {
    frame = requestAnimationFrame(step)
    const { top, bottom } = container.getBoundingClientRect()
    const by = edgeScrollStep(finger().y, top, bottom)
    if (by === 0) return
    const before = container.scrollTop
    container.scrollTop += by
    if (container.scrollTop !== before) scrolled()
  }
  return () => cancelAnimationFrame(frame)
}
