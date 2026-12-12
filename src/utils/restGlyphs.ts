/**
 * Rest signs as SVG paths at the tab's size, each centred on (0, 0) (made once from the Bravura
 * outlines VexFlow ships, SIL Open Font License 1.1; see THIRD_PARTY_NOTICES.md). Shorter rests
 * than an eighth repeat its flag along the stem, as their glyphs do.
 *
 * The tab drew rests as Unicode music symbols in an SVG <text>. No font we ship has them, so
 * every layout of the tab searched the system fonts for one: about 75 ms per layout on a
 * desktop, 300 ms with the CPU 4× slowed, three times during startup (HANDOVER 3.59); and on a
 * device without such a font the rest was a box. Paths draw the same everywhere.
 */
const PATHS: Record<'w' | 'h' | 'q' | 'e', string> = {
  // restWhole: 6.5 × 3.3 px
  w: 'm3.2 1.1l0-2.2c0-.3-.2-.6-.5-.6l-5.4 0c-.3 0-.5 .3-.5 .6l0 2.2c0 .3 .2 .6 .5 .6l5.4 0c.3 0 .5-.3 .5-.6z',
  // restHalf: 6.5 × 3.3 px
  h: 'm3.2 1l0-2.1c0-.3-.2-.6-.5-.6l-5.4 0c-.3 0-.5 .3-.5 .6l0 2.1c0 .4 .2 .7 .5 .7l5.4 0c.3 0 .5-.3 .5-.7z',
  // restQuarter: 6.2 × 17.2 px
  q: 'm-1.3 .9c.3 .4 .7 .9 1 1.3c0 .1 .1 .3 .1 .4c0 0 0 0 0 0c-.1 .1-.2 .2-.3 .2c-.1 0-.3-.1-.3-.1c-.1 0-.1 0-.1 0l-.2-.1c-1.2 0-2 1.1-2 2.2c0 1.2 1 2.3 2.7 3.6c.2 .2 .4 .2 .6 .2c.1 0 .3 0 .3-.1c0-.1 .1-.1 .1-.2c0-.2-.2-.4-.4-.5c-.3 0-.6-.7-.6-.9c-.1-.2-.1-.4-.1-.6c0-.9 .5-1.7 1.5-1.7c.6 0 1.4 .3 1.8 .4l0 .1c.1 0 .1 0 .2 0c.1 0 .1 0 .1-.1c0-.3-.6-1-.8-1.3c-.9-1.1-1.6-1.9-1.6-3.2c0 0 0-.1 0-.1l0-.2c0 0 0 0 0 0c.1-1.4 .9-2.5 1.5-3.4c.1-.1 .1-.2 .1-.3c0-.3-.1-.5-.1-.5c0 0-3.4-4-3.8-4.4c-.1-.2-.3-.2-.4-.2c-.2 0-.5 .1-.5 .5c0 .1 .1 .2 .1 .3c.1 .3 1.4 1.5 1.4 3.1c0 .9-.3 1.9-1.4 2.9c-.2 .3-.3 .5-.3 .7c0 .3 .3 .6 .3 .6z',
  // rest8th: 5.7 × 9.8 px
  e: 'm.2-3.3c0-.9-.6-1.6-1.5-1.6c-.9 0-1.5 .7-1.5 1.6c0 .4 .2 .9 .6 1.1c.3 .3 .8 .4 1.2 .4c.3 0 .7 0 .9-.1c.3-.1 .5-.2 .9-.4c0 0 0 0 .1 0c.1 0 .1 .1 .1 .2c0 .1 0 .2 0 .3c-.1 .3-1.8 4.9-2.2 6.4c0 .3 .5 .3 .7 .3c.2 0 .5 0 .8-.2c.1-.1 2.3-8.2 2.3-8.2c.1-.4 .2-.7 .2-.9c0-.2-.2-.3-.2-.3c-.1 0-.2 0-.3 .1c-.2 .1-1.3 1.5-2.1 1.5z',
}

/** Height of the whole and half rest bars: the whole rest hangs from a line, the half sits on one. */
export const BAR_REST_HEIGHT = 3.3

/** Each further flag of a 16th, 32nd or 64th rest: the eighth rest moved down its stem. */
const FLAG_STEP = { x: -1.8, y: 5.8 }
const FLAGS: Record<string, number> = { s: 2, t: 3, z: 4, o: 5 }

export interface RestShape {
  /** One path per flag (one for the others), relative to the rest's centre. */
  paths: { d: string; dx: number; dy: number }[]
  kind: 'whole' | 'half' | 'other'
}

/** The rest sign for a duration code ('q', 'er', 'w' �); unknown lengths get a quarter rest. */
export function restShape(duration: string): RestShape {
  const code = duration.charAt(0)
  if (code === 'w') return { kind: 'whole', paths: [{ d: PATHS.w, dx: 0, dy: 0 }] }
  if (code === 'h') return { kind: 'half', paths: [{ d: PATHS.h, dx: 0, dy: 0 }] }
  const flags = code === 'e' ? 1 : (FLAGS[code] ?? 0)
  if (flags === 0) return { kind: 'other', paths: [{ d: PATHS.q, dx: 0, dy: 0 }] }
  // Centre the whole stack of flags on (0, 0).
  const middle = (flags - 1) / 2
  return {
    kind: 'other',
    paths: Array.from({ length: flags }, (_, flag) => ({
      d: PATHS.e,
      dx: (flag - middle) * FLAG_STEP.x,
      dy: (flag - middle) * FLAG_STEP.y,
    })),
  }
}
