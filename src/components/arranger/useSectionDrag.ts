import { onBeforeUnmount, ref } from 'vue'
import type { SongSection } from '../../services/arranger/songSections'

export interface SectionDrag {
  section: SongSection
  mode: 'move' | 'copy' | 'resize'
  /** where the section would land (in front of this bar); null = nothing would change */
  to: number | null
  /** the new length while resizing */
  length: number
}

interface Options {
  sections: () => readonly SongSection[]
  barWidth: () => number
  /** the song's width in px: no scrolling past it */
  end: () => number
  /** the scrolling grid */
  scroller: () => HTMLElement | null
  drop: (drag: SectionDrag) => void
}

const START_DISTANCE = 5
const EDGE = 36

/** Scrolls `body` while `x()` is at one of its edges; `onScroll` after every step. */
function edgeScroller(
  body: () => HTMLElement | null,
  x: () => number | null,
  end: () => number,
  onScroll: () => void,
) {
  let frame = 0
  function step(): void {
    frame = 0
    const [el, at] = [body(), x()]
    if (el == null || at == null) return
    const { left, right } = el.getBoundingClientRect()
    const by = at > right - EDGE ? 12 : at < left + EDGE ? -12 : 0
    if (by === 0) return
    const to = Math.min(Math.max(0, end() - el.clientWidth), el.scrollLeft + by)
    if (to === el.scrollLeft || to < 0) return
    el.scrollLeft = to
    onScroll()
    frame = requestAnimationFrame(step)
  }
  return {
    check: () => {
      if (frame === 0) frame = requestAnimationFrame(step)
    },
    stop: () => {
      cancelAnimationFrame(frame)
      frame = 0
    },
  }
}

/** Window listeners that come and go together. */
function windowListeners(handlers: [string, (event: never) => void, boolean?][]) {
  return (on: boolean) => {
    for (const [type, handler, capture] of handlers) {
      if (on) window.addEventListener(type, handler as EventListener, capture)
      else window.removeEventListener(type, handler as EventListener, capture)
    }
  }
}

/** What the drag would do with the pointer at `bar` (fractional). */
function dragTo(
  sections: readonly SongSection[],
  { section, resize }: { section: SongSection; resize: boolean },
  bar: number,
  copy: boolean,
): SectionDrag {
  if (resize) {
    const length = Math.max(1, Math.round(bar) - section.startBlock)
    return { section, mode: 'resize', to: null, length }
  }
  const borders = [0, ...sections.map(({ endBlock }) => endBlock)]
  const border = borders.reduce((best, at) => (Math.abs(at - bar) < Math.abs(best - bar) ? at : best))
  const inPlace = !copy && border >= section.startBlock && border <= section.endBlock
  return {
    section,
    mode: copy ? 'copy' : 'move',
    to: inPlace ? null : border,
    length: section.endBlock - section.startBlock,
  }
}

/** Where the pointer is and whether it copies (Alt, Ctrl). */
interface Pointer {
  clientX: number
  copy: boolean
}

/**
 * Dragging section blocks with the mouse or a pen: the block moves to another border between
 * sections, with Alt or Ctrl it is copied there, its right edge makes it longer or shorter.
 * Touch keeps scrolling the grid (the block's menu does all of it). Escape gives up.
 */
export function useSectionDrag(options: Options) {
  const drag = ref<SectionDrag | null>(null)
  let start: { x: number; section: SongSection; resize: boolean } | null = null
  let last: Pointer | null = null
  let suppressed = false

  function barAt(clientX: number): number {
    const body = options.scroller()!
    const { left, width } = body.getBoundingClientRect()
    // narrow windows show the sequencer scaled down (CSS zoom)
    const scale = width / body.offsetWidth || 1
    return (body.scrollLeft + (clientX - left) / scale) / options.barWidth()
  }

  function update(pointer: Pointer): void {
    if (start == null) return
    last = pointer
    drag.value = dragTo(options.sections(), start, barAt(pointer.clientX), pointer.copy)
  }

  const scroller = edgeScroller(
    options.scroller,
    () => (drag.value && last ? last.clientX : null),
    options.end,
    () => last && update(last),
  )

  function onMove(event: PointerEvent): void {
    if (start == null) return
    if (drag.value == null && Math.abs(event.clientX - start.x) < START_DISTANCE) return
    update({ clientX: event.clientX, copy: event.altKey || event.ctrlKey || event.metaKey })
    scroller.check()
  }

  function onKey(event: KeyboardEvent): void {
    if (event.key === 'Escape' && drag.value != null) {
      event.preventDefault()
      event.stopPropagation()
      finish()
      // the click that follows the release belongs to the drag
      suppressed = true
    } else if (last != null && (event.key === 'Alt' || event.key === 'Control')) {
      event.preventDefault()
      update({ clientX: last.clientX, copy: event.type === 'keydown' })
    }
  }

  function onUp(): void {
    const result = drag.value
    suppressed = result != null
    finish()
    if (result) options.drop(result)
    // no click comes when the pointer is released somewhere else
    setTimeout(() => (suppressed = false))
  }

  const listen = windowListeners([
    ['pointermove', onMove],
    ['pointerup', onUp],
    ['pointercancel', finish],
    ['keydown', onKey, true],
    ['keyup', onKey, true],
  ])

  function finish(): void {
    start = null
    last = null
    drag.value = null
    scroller.stop()
    listen(false)
  }

  function begin(event: PointerEvent, section: SongSection, resize = false): void {
    if (event.button !== 0 || event.pointerType === 'touch') return
    finish()
    suppressed = false
    start = { x: event.clientX, section, resize }
    listen(true)
  }

  onBeforeUnmount(finish)
  /** `clickSuppressed`: whether a click is only the end of a drag. */
  return { drag, begin, clickSuppressed: () => suppressed }
}
