import { announce } from '../../stores/announcerState'
import { buzz } from '../../utils/haptics'
import { orderedRange } from '../editor/rangeSelection'
import {
  dispatchLongPressMenu,
  GESTURE_EVENTS,
  longPressDrag,
  TOUCH_SLOP,
  type LongPressDrag,
  type Point,
} from '../touchGestures'
import { startEdgeScroll } from './edgeScroll'

/**
 * Selecting with a finger: hold a string, then drag. It drives the mouse's range drag
 * (`useTabRangeSelection`) with mouse events of its own, so both select the same way. A finger
 * that lifts without dragging opens the note menu, as before.
 */

const mouse = (type: string, { x, y }: Point): MouseEvent => {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0 })
  GESTURE_EVENTS.add(event)
  return event
}

/** A ring where the hold was recognised: iPhones don't buzz. */
function showHold({ x, y }: Point): HTMLElement {
  const ring = document.createElement('div')
  ring.className = 'phone-hold'
  ring.setAttribute('aria-hidden', 'true')
  ring.style.left = `${x}px`
  ring.style.top = `${y}px`
  document.body.append(ring)
  return ring
}

export function startTouchSelection(container: HTMLElement): () => void {
  let holding = false
  // The tab pans natively; once a hold is recognised its moves select instead of scrolling. Has
  // to listen before the touch starts, or the browser won't wait for the answer.
  const keepStill = (event: Event) => {
    if (holding && event.cancelable) event.preventDefault()
  }
  container.addEventListener('touchmove', keepStill, { passive: false })

  function hold(start: Point, target: Element | null): LongPressDrag {
    holding = true
    buzz(12)
    const ring = showHold(start)
    // Scrolled out of the drawn rows, the element is gone but still gets the touch's moves.
    target?.addEventListener('touchmove', keepStill, { passive: false })
    const onString = target?.hasAttribute('data-string') === true
    let point = start
    let stopScrolling: (() => void) | null = null
    return {
      move(next) {
        point = next
        if (!onString) return
        if (stopScrolling == null) {
          if (Math.hypot(next.x - start.x, next.y - start.y) <= TOUCH_SLOP) return
          ring.remove()
          target.dispatchEvent(mouse('mousedown', start))
          stopScrolling = startEdgeScroll(
            container,
            () => point,
            () => window.dispatchEvent(mouse('mousemove', point)),
          )
        }
        window.dispatchEvent(mouse('mousemove', next))
      },
      end(cancelled) {
        holding = false
        ring.remove()
        target?.removeEventListener('touchmove', keepStill)
        if (stopScrolling != null) {
          stopScrolling()
          window.dispatchEvent(mouse('mouseup', point))
          const range = orderedRange()
          if (range != null)
            announce(
              `Selected bar ${range[0].blockId + 1} beat ${range[0].beatId + 1} to bar ${range[1].blockId + 1} beat ${range[1].beatId + 1}`,
            )
        } else if (!cancelled) dispatchLongPressMenu(start, target)
      },
    }
  }

  // The A/B handles follow the pointer by themselves. The browser must not scroll meanwhile
  // (Chrome ignores `touch-action` on parts of an SVG); near the edge the tab scrolls under it.
  const onHandleDown = (down: PointerEvent) => {
    const target = down.target as Element
    if (down.pointerType !== 'touch' || !target.closest('.loop-handle')) return
    holding = true
    // The handle is drawn anew in every row it reaches; the touch stays with the old one.
    target.addEventListener('touchmove', keepStill, { passive: false })
    let point = { x: down.clientX, y: down.clientY }
    const follow = (event: PointerEvent) => {
      point = { x: event.clientX, y: event.clientY }
    }
    const stop = startEdgeScroll(
      container,
      () => point,
      () => window.dispatchEvent(new PointerEvent('pointermove', { clientX: point.x, clientY: point.y })),
    )
    const finish = () => {
      holding = false
      stop()
      target.removeEventListener('touchmove', keepStill)
      window.removeEventListener('pointermove', follow)
      window.removeEventListener('pointerup', finish)
      window.removeEventListener('pointercancel', finish)
    }
    window.addEventListener('pointermove', follow)
    window.addEventListener('pointerup', finish)
    window.addEventListener('pointercancel', finish)
  }
  container.addEventListener('pointerdown', onHandleDown, true)

  longPressDrag.start = hold
  return () => {
    longPressDrag.start = null
    container.removeEventListener('touchmove', keepStill)
    container.removeEventListener('pointerdown', onHandleDown, true)
  }
}
