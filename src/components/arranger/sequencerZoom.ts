import { nextTick } from 'vue'
import { sequencerState } from '../../stores/sequencerState'

/** How wide the sequencer draws a bar (Big win 53): from the whole song to a few bars with notes. */

export const NORMAL_BAR = 30
const WIDTHS = [2, 3, 4, 6, 8, 11, 15, 20, NORMAL_BAR, 42, 60, 85, 120, 170, 240, 320]
/** From here on the rows show their notes. */
export const PREVIEW_FROM = 42

const grid = () => document.getElementById('sequencerMainBody')

/** As wide as the window: the sequencer itself is only as wide as its bars. */
export const sequencerStrip = () => document.querySelector<HTMLElement>('.bottomBars')

let pendingScroll: number | null = null

/** The bar at window x `at` (default: the middle) stays where it is. */
function setWidth(width: number, at?: number): void {
  const body = grid()
  const before = sequencerState.barWidth
  if (body == null || width === before) return
  // several steps before the next paint: the scroll position is still to come
  const scrolled = pendingScroll ?? body.scrollLeft
  const { left, width: shown } = body.getBoundingClientRect()
  // in px of the page: narrow windows show the sequencer scaled down (CSS zoom)
  const x = at == null ? body.clientWidth / 2 : ((at - left) * body.offsetWidth) / shown
  const bars = (scrolled + x) / before
  sequencerState.barWidth = width
  pendingScroll = Math.max(0, bars * width - x)
  void nextTick(() => {
    if (pendingScroll != null) body.scrollLeft = pendingScroll
    pendingScroll = null
  })
}

export const canZoom = (step: -1 | 1): boolean => nextWidth(step) != null

const nextWidth = (step: -1 | 1) =>
  step > 0
    ? WIDTHS.find((width) => width > sequencerState.barWidth)
    : WIDTHS.filter((width) => width < sequencerState.barWidth).at(-1)

export function zoomSequencer(step: -1 | 1, at?: number): void {
  const width = nextWidth(step)
  if (width != null) setWidth(width, at)
}

/** Every bar in view, as wide as that allows. */
export function zoomToSong(bars: number): void {
  const [body, strip] = [grid(), sequencerStrip()]
  if (body == null || strip == null || bars === 0) return
  const { left, width: shown } = body.getBoundingClientRect()
  const room = ((strip.getBoundingClientRect().right - left) * body.offsetWidth) / shown
  const width = (room - 2) / bars
  // whole px, or quarters when that few: the cells and the blocks over them add up alike
  const exact = width >= 8 ? Math.floor(width) : Math.floor(width * 4) / 4
  setWidth(Math.min(WIDTHS.at(-1)!, Math.max(1, exact)))
  void nextTick(() => grid()?.scrollTo({ left: 0 }))
}

export const zoomNormal = (): void => setWidth(NORMAL_BAR)

/** Every how many bars there is room for a number. */
export const numberStep = (width: number): number => [1, 2, 5, 10, 20, 50].find((n) => n * width >= 24) ?? 50
