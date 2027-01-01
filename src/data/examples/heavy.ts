import type { Beat } from '../../stores/song'
import { line } from '../songNotation'

/**
 * Riffs for guitars with a dropped low string, written by fret. In a line (`songNotation.ts`),
 * besides the usual notes:
 *
 *   e:M0   the low string at that fret, palm-muted
 *   e:N3   the low string, open
 *   q:P5   a power chord: one finger across the three lowest strings
 *
 * The bass reads the same text on its own low string and plays the root of every chord.
 */

const NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B']
const RIFF_NOTE = /:([MNP])(\d+)/g

/** C4 for 60. */
export const noteName = (pitch: number) => `${NAMES[pitch % 12]}${Math.floor(pitch / 12) - 1}`

const noteOn = (tuning: number[], string: number, fret: number) => {
  return `${noteName(tuning[string] + fret)}/${tuning.length - string}`
}

export const riffOn =
  (tuning: number[], position = 0) =>
  (text: string, quarters = 4): Beat[][] =>
    line(
      tuning,
      `<f> ${text.replace(RIFF_NOTE, (_, kind: string, fret: string) => {
        const strings = kind === 'P' ? [0, 1, 2] : [0]
        const notes = strings.map((string) => noteOn(tuning, string, Number(fret))).join('+')
        return `:${notes}${kind === 'M' ? 'p' : ''}`
      })}`,
      { position, quarters },
    )

export const riffBass =
  (tuning: number[]) =>
  (text: string, quarters = 4): Beat[][] =>
    line(
      tuning,
      `<f> ${text.replace(RIFF_NOTE, (_, _kind, fret: string) => `:${noteOn(tuning, 0, Number(fret))}`)}`,
      { position: 0, quarters },
    )
