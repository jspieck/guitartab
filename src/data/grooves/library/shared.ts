import type { DrumRows } from '../format'

/** Bars several grooves share: count-ins and last hits. */

/** Hats in quarters, four eighths into the song: for grooves that start right on the beat. */
export const COUNT_HATS: DrumRows = { hat: 'x... x... x... x.x.' }
/** One hit of crash and kick, left to ring. */
export const LAST_HIT: DrumRows = { crash: 'X... .... .... ....', kick: 'x... .... .... ....' }
export const LAST_HIT_3: DrumRows = { crash: 'X... .... ....', kick: 'x... .... ....' }
/** The same over the twelve steps of a shuffle bar. */
export const LAST_HIT_12: DrumRows = { crash: 'X.. ... ... ...', kick: 'x.. ... ... ...' }
/** Two hits and out: "ba-dam". */
export const TWO_HITS: DrumRows = {
  crash: 'X... .... X... ....',
  snare: '.... .... X... ....',
  kick: 'x... ..x. x... ....',
}
export const EIGHTHS = 'x.x. x.x. x.x. x.x.'
export const QUARTERS = 'x... x... x... x...'
export const SIXTEENTHS = 'xxxx xxxx xxxx xxxx'
export const BACKBEAT = '.... X... .... X...'
