/**
 * Geometry of the on-screen fretboard (`components/Fretboard.vue`): which neck positions
 * it shows and how a column maps to a tab fret. "Neck fret" counts from the nut, capo
 * included (like `SoundingNote.fret`); "tab fret" counts from the capo (like the song data).
 */

/** Frets shown after the open column. */
export const FRETBOARD_FRETS = 24

const SINGLE_INLAYS = new Set([3, 5, 7, 9, 15, 17, 19, 21])
const DOUBLE_INLAYS = new Set([12, 24])

/** A dot on the board: a sounding note, or a note of the beat at the cursor. */
export interface FretboardMark {
  /** Data string (0 = lowest). */
  string: number
  neckFret: number
  /** The note at the cursor (drawn in the accent colour). */
  current?: boolean
  /** One of the next beats (1 = the next), drawn as a fading ring (practice dock, Big win 28). */
  ahead?: number
  /** A note of the scale/arpeggio overlay (Big win 44), drawn under the others; clickable. */
  scale?: 'root' | 'tone'
  /** Text in the dot (the overlay's note names). */
  label?: string
}

export interface FretboardColumn {
  /** Position on the neck, counted from the nut. */
  neckFret: number
  /** The fret this column enters in the tab; negative below the capo. */
  tabFret: number
  /** Inlay dots in this column: 0, 1 or 2. */
  inlays: number
}

/** Inlay dots a neck fret carries (12 and 24 have two). */
export function inlayCount(neckFret: number): number {
  if (DOUBLE_INLAYS.has(neckFret)) return 2
  return SINGLE_INLAYS.has(neckFret) ? 1 : 0
}

/** A real neck halves its spacing every 12 frets; drawn that way, fret 24 is too narrow for a dot. */
const FRET_DAMPING = 1.6

/** Relative widths of frets 1…frets, narrowing towards the body (they add up to `frets`). */
export function fretWidths(frets = FRETBOARD_FRETS): number[] {
  const widths = Array.from({ length: frets }, (_, index) => 2 ** (-index / (12 * FRET_DAMPING)))
  const total = widths.reduce((sum, width) => sum + width, 0)
  return widths.map((width) => (width * frets) / total)
}

/**
 * How many of the low strings are wound: all but the plain top three, and every string of a
 * bass (four or five strings).
 */
export function woundStrings(count: number): number {
  return count === 4 || count === 5 ? count : Math.max(0, count - 3)
}

/** The neck fret drawn in column 0: the capo when counting from it, else the nut. */
export function firstNeckFret(capo: number, fromCapo: boolean): number {
  return fromCapo ? Math.max(0, capo) : 0
}

/**
 * Columns 0…frets. Counted from the capo, column 0 is the capo itself and the columns are
 * tab frets 0…frets; otherwise they are the neck from the nut and the capo sits inside it.
 */
export function fretboardColumns(
  capo: number,
  fromCapo: boolean,
  frets = FRETBOARD_FRETS,
): FretboardColumn[] {
  const first = firstNeckFret(capo, fromCapo)
  return Array.from({ length: frets + 1 }, (_, column) => {
    const neckFret = first + column
    return { neckFret, tabFret: neckFret - Math.max(0, capo), inlays: inlayCount(neckFret) }
  })
}

/** Column of a neck fret, or -1 when it is off the board. */
export function columnOfNeckFret(
  neckFret: number,
  capo: number,
  fromCapo: boolean,
  frets = FRETBOARD_FRETS,
): number {
  const column = neckFret - firstNeckFret(capo, fromCapo)
  return column >= 0 && column <= frets ? column : -1
}
