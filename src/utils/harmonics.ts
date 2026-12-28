import type { Note } from '../types/song'

/** Natural harmonics by node fret: semitones above the open string they sound. */
export const HARMONIC_NODES: Readonly<Record<number, number>> = {
  12: 12,
  7: 19,
  19: 19,
  5: 24,
  24: 24,
  4: 28,
  9: 28,
  16: 28,
}

/** Artificial, tapped and pinch harmonics are taken an octave above the fretted note. */
const OCTAVE = 12

/**
 * The fret whose pitch a note sounds: a harmonic sounds higher than the fret it is played at
 * (a natural one at the 7th fret an octave and a fifth above the open string).
 */
export function soundingFret(note: Pick<Note, 'fret' | 'artificialStyle'>): number {
  if (!note.artificialStyle) return note.fret
  if (note.artificialStyle === 'N.H.') return HARMONIC_NODES[note.fret] ?? note.fret
  return note.fret + OCTAVE
}
