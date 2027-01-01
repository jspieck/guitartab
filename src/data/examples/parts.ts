import type { Beat } from '../../stores/song'
import { COLORS, DRUM_STRINGS, drumBar, type Mix, type PartTrack, pitchOf, times } from '../songNotation'
import { noteName } from './heavy'

/** Short forms the example songs share: tracks, bars per chord, bass notes, drum endings. */

/** A track: volume, balance, reverb and chorus as in `Mix`. */
export const part = (
  name: string,
  strings: number[],
  program: number,
  color: keyof typeof COLORS,
  [volume, balance, reverb = 10, chorus = 0]: [number, number, number?, number?],
): PartTrack => {
  const mix: Mix = { volume, balance, reverb, ...(chorus > 0 ? { chorus } : {}) }
  return { name, strings, program, color: COLORS[color], mix }
}

export const drumPart = (volume: number, reverb = 12, name = 'Drums'): PartTrack => ({
  ...part(name, DRUM_STRINGS, 0, 'grey', [volume, 63, reverb]),
  drums: true,
})

/** One bar per chord. */
export const each = (chords: string[], play: (chord: string, bar: number) => string) =>
  chords.map(play).join('|')

const LOWEST = 28

/** A chord's notes on the bass: root (from the low E up), third or its neighbour, fifth, seventh or sixth, octave. */
export function bassNotes(chord: string) {
  const [, name] = /^([A-G][#b]?)/.exec(chord) ?? []
  if (name == null) throw new Error(`No root: ${chord}`)
  const root = LOWEST + ((((pitchOf(`${name}1`) - LOWEST) % 12) + 12) % 12)
  const minor = /^[A-G][#b]?m(?!aj)/.test(chord)
  const fifth = chord.includes('b5') ? 6 : 7
  // below the root where it would climb too high
  const under = root + fifth > 43 ? root + fifth - 12 : root + fifth
  return {
    root: noteName(root),
    third: noteName(root + (minor ? 3 : 4)),
    fifth: noteName(under),
    upperFifth: noteName(root + fifth),
    sixth: noteName(root + (minor ? 10 : 9)),
    octave: noteName(root + 12),
  }
}

export const silent = (bars: number): Beat[][] => times(bars, [drumBar({})])

export const lastHit = (dynamic = 'f') =>
  drumBar({ crash: 'X... .... .... ....', kick: 'x... .... .... ....' }, { dynamic })
