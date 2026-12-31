import type { MarkerSection } from './markerSections'

/**
 * The phone's song timeline drawn as a guitar neck (`components/compact/SongNeck.vue`): the
 * bars are frets, with inlays where a guitar has them. Pure geometry; positions are bars from
 * the song's start (2.5 = the middle of the third bar).
 */

/** Bars between two frets: long songs get a fret every 2 or 4 bars, or they would be a grille. */
export function barsPerFret(barCount: number): number {
  if (barCount > 80) return Math.ceil(barCount / 160) * 8
  if (barCount > 40) return 4
  return barCount > 24 ? 2 : 1
}

export interface NeckFret {
  /** Fret number from 1. */
  fret: number
  /** Bar line the fret stands on. */
  at: number
  /** Middle of the space before it, where its inlay sits. */
  middle: number
  /** Pearl dots: one at 3, 5, 7 and 9, two at 12, and so on up the neck. */
  inlays: 0 | 1 | 2
}

export function neckFrets(barCount: number): NeckFret[] {
  const step = barsPerFret(barCount)
  return Array.from({ length: Math.ceil(barCount / step) }, (_, index) => {
    const fret = index + 1
    const middle = (index + 0.5) * step
    const place = fret % 12
    const inlays = middle >= barCount ? 0 : place === 0 ? 2 : [3, 5, 7, 9].includes(place) ? 1 : 0
    return { fret, at: Math.min(barCount, fret * step), middle, inlays }
  })
}

export interface SectionLabel extends MarkerSection {
  /** px from the neck's left end */
  left: number
  /** px: the tap area, at least a finger wide */
  width: number
}

const LABEL_CHAR_WIDTH = 7
const LABEL_PADDING = 26
export const MIN_TAP_WIDTH = 44

/**
 * The section names that fit above a neck of `width` px without touching, in song order.
 * `first` lists start bars that get their name before the others (the looped section, the
 * one playing). A name that would run over the end moves left.
 */
export function placeSectionLabels(
  sections: readonly MarkerSection[],
  barCount: number,
  width: number,
  first: readonly number[] = [],
): SectionLabel[] {
  const rank = (section: MarkerSection) => {
    const index = first.indexOf(section.startBlock)
    return index < 0 ? first.length : index
  }
  const placed: SectionLabel[] = []
  for (const section of [...sections].sort((a, b) => rank(a) - rank(b) || a.startBlock - b.startBlock)) {
    const label = Math.max(MIN_TAP_WIDTH, section.text.length * LABEL_CHAR_WIDTH + LABEL_PADDING)
    const left = Math.max(0, Math.min((section.startBlock / Math.max(1, barCount)) * width, width - label))
    if (placed.some((other) => left < other.left + other.width && left + label > other.left)) continue
    placed.push({ ...section, left, width: Math.min(label, width) })
  }
  return placed.sort((a, b) => a.left - b.left)
}

/** The position under a finger `x` px along a neck of `width` px. */
export function neckPosition(x: number, width: number, barCount: number): number {
  if (width <= 0) return 0
  return Math.min(1, Math.max(0, x / width)) * barCount
}

/** A loop `[start, end)` in whole bars after one of its capos was dragged; it keeps at least a bar. */
export function dragCapo(
  loop: readonly [number, number],
  edge: 'start' | 'end',
  position: number,
  barCount: number,
): [number, number] {
  const bar = Math.round(position)
  if (edge === 'start') return [Math.max(0, Math.min(bar, Math.ceil(loop[1]) - 1)), Math.ceil(loop[1])]
  return [Math.floor(loop[0]), Math.min(barCount, Math.max(bar, Math.floor(loop[0]) + 1))]
}
