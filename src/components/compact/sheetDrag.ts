/** Where a phone sheet goes when the finger lets go of its header (`PhoneSheet.vue`). Pure. */

export interface SheetDrag {
  /** px the finger moved, towards closing is positive */
  travelled: number
  /** px the sheet is pushed off the screen now; 0 is full height */
  offset: number
  /** px per ms at the end */
  speed: number
  /** offset of the half-height rest; 0 when there is only one size (the side panel) */
  half: number
  /** the sheet's height, or width as a side panel */
  size: number
}

const TAP = 6
/** How far a throw carries: px per (px per ms). */
const THROW = 180
const SIDE_CLOSE = 110

export function dragEnd({ travelled, offset, speed, half, size }: SheetDrag): 'full' | 'half' | 'close' {
  // A tap on the header switches between the two heights.
  if (Math.abs(travelled) < TAP) return half > 0 && offset < half / 2 ? 'half' : 'full'
  const target = offset + speed * THROW
  if (half === 0) return target > SIDE_CLOSE ? 'close' : 'full'
  if (target > half + (size - half) * 0.35) return 'close'
  return target > half / 2 ? 'half' : 'full'
}
