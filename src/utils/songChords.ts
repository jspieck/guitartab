import { toRaw } from 'vue'
import type { TabChordData } from '../types/tab'
import type { songState } from '../stores/songState'

/** A chord of the strip above the phone's tab. */
export interface StripChord {
  name: string
  /** Highest string first, as in `beat.chord`. */
  frets: number[]
  fingers: number[]
}

/** Two lines at most: the rest is in the chord library. */
const MAX_LINES = 2
/** The room one chord takes in the strip: closer together when that saves a line. */
const MIN_WIDTH = 48
const MAX_WIDTH = 58
export const STRIP_CHORD_HEIGHT = 62

const mostPerLine = (width: number): number => Math.max(1, Math.floor(width / MIN_WIDTH))

/** The strip's columns for `count` chords in `width`. */
export function stripColumns(count: number, width: number): { perLine: number; chordWidth: number } {
  const roomy = Math.max(1, Math.floor(width / MAX_WIDTH))
  const perLine = count <= roomy ? roomy : mostPerLine(width)
  return { perLine, chordWidth: Math.min(MAX_WIDTH, width / perLine) }
}

/** The different chords of a track that have a fingering, in the order they first come up. */
export function stripChords(
  bars: (typeof songState)['measures'][number] | undefined,
  width: number,
): StripChord[] {
  const most = mostPerLine(width) * MAX_LINES
  const chords = new Map<string, StripChord>()
  for (const voices of toRaw(bars) ?? [])
    for (const beats of voices)
      for (const beat of beats) {
        const chord = beat.chord as TabChordData | null | undefined
        const frets = chord?.frets ?? []
        if (!chord?.name || !frets.some((fret) => fret >= 0)) continue
        const key = `${chord.name}:${frets.join()}`
        if (!chords.has(key))
          chords.set(key, { name: chord.name, frets: [...frets], fingers: [...(chord.fingers ?? [])] })
        if (chords.size === most) return [...chords.values()]
      }
  return [...chords.values()]
}

export function stripHeight(count: number, width: number): number {
  return Math.ceil(count / stripColumns(count, width).perLine) * STRIP_CHORD_HEIGHT
}
