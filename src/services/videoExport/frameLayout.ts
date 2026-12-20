/**
 * The video frame's size and regions: a header strip (title, clock), the sheet, the
 * fretboard dock at the bottom and the watermark's corner. Landscape (16:9) shows the whole
 * row width; portrait (9:16, for phones and shorts) zooms in and follows the playhead. Pure.
 */

export type VideoAspect = 'landscape' | 'portrait'
export type VideoQuality = '720p' | '1080p'

export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

export interface FrameLayout {
  width: number
  height: number
  /** one design pixel (layouts are designed for 1080 on the short side) */
  unit: number
  header: Rect
  sheet: Rect
  dock: Rect | null
  /** the part of the sheet's width shown at once (1 = the whole row) */
  sheetView: number
}

export function frameSize(aspect: VideoAspect, quality: VideoQuality): { width: number; height: number } {
  const short = quality === '1080p' ? 1080 : 720
  const long = quality === '1080p' ? 1920 : 1280
  return aspect === 'landscape' ? { width: long, height: short } : { width: short, height: long }
}

export function frameLayout(aspect: VideoAspect, quality: VideoQuality, withDock: boolean): FrameLayout {
  const { width, height } = frameSize(aspect, quality)
  const unit = Math.min(width, height) / 1080
  const landscape = aspect === 'landscape'
  const headerHeight = Math.round((landscape ? 72 : 150) * unit)
  const dockHeight = withDock ? Math.round((landscape ? 250 : 340) * unit) : 0
  const margin = Math.round((landscape ? 36 : 0) * unit)
  const header = { x: 0, y: 0, width, height: headerHeight }
  const dock = withDock ? { x: 0, y: height - dockHeight, width, height: dockHeight } : null
  const sheet = {
    x: margin,
    y: headerHeight,
    width: width - 2 * margin,
    height: height - headerHeight - dockHeight,
  }
  return { width, height, unit, header, sheet, dock, sheetView: landscape ? 1 : 0.5 }
}

/** Frets the dock shows: up to the highest fret the track plays (at least 12, at most 24). */
export function dockFretCount(highestFret: number): number {
  return Math.min(24, Math.max(12, Math.ceil((highestFret + 1) / 2) * 2))
}

/** Fret wire x positions from the nut (index 0) for `frets` frets, a real neck's narrowing a little damped. */
export function fretPositions(left: number, width: number, frets: number): number[] {
  const scale = (fret: number) => 1 - 2 ** (-fret / 12 / 1.6)
  const full = scale(frets)
  return Array.from({ length: frets + 1 }, (_, fret) => left + (width * scale(fret)) / full)
}
