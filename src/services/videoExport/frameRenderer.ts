import { beatNotes, upcomingBeats, type DockNote, type DockSong } from '../practiceDock'
import { dockFretCount, fretPositions, type FrameLayout, type Rect } from './frameLayout'
import type { SheetSource } from './sheetSource'
import { cameraTarget, clock, playheadAt, rowChanges, scrollAt, type TimelineBeat } from './videoTimeline'

/**
 * Draws one video frame on a 2D canvas: the header (title, clock), the sheet scrolled to
 * the playing row with the playhead gliding over it, the fretboard dock with the sounding and
 * the next notes, the title card at the start (fading out) and the watermark. Colours are the
 * design tokens' primitives, read from the page once (the video is always on white paper).
 */

export interface SceneText {
  title: string
  artist: string
  /** track name, tuning, tempo, capo */
  details: string
}

export interface SceneOptions {
  titleSeconds: number
  watermark: boolean
  /** seconds of the whole video */
  duration: number
  portrait: boolean
}

export interface DockSource {
  song: DockSong
  voiceId: number
  /** the highest neck fret the track plays */
  highestFret: number
}

const PALETTE_TOKENS = {
  paper: '--gray-0',
  rule: '--gray-200',
  text: '--gray-900',
  muted: '--gray-550',
  faint: '--gray-400',
  accent: '--blue-600',
  playhead: '--blue-400',
  note: '--blue-500',
  next: '--amber-400',
  wood: '--wood-900',
  woodEdge: '--wood-800',
  fret: '--gray-350',
  inlay: '--gray-250',
  string: '--string-400',
  stringBright: '--string-300',
  nut: '--wood-100',
} as const

export type Palette = Record<keyof typeof PALETTE_TOKENS, string>

/** The colours, from tokens.css (primitives, the same in both themes). */
export function readPalette(): Palette {
  const style = getComputedStyle(document.documentElement)
  const entries = Object.entries(PALETTE_TOKENS).map(([name, token]) => [
    name,
    style.getPropertyValue(token).trim(),
  ])
  return Object.fromEntries(entries) as Palette
}

export function readFontFamily(): string {
  return getComputedStyle(document.documentElement).getPropertyValue('--font-ui').trim() || 'sans-serif'
}

const INLAYS = [3, 5, 7, 9, 15, 17, 19, 21]
const DOUBLE_INLAYS = [12, 24]

export class FrameRenderer {
  private readonly changes: { time: number; row: number }[]

  private readonly scale: number

  /** sheet units shown across the sheet area */
  private readonly viewWidth: number

  private readonly span: { left: number; right: number }

  private cameraX: number | null = null

  private lastTime = 0

  private dockBackground: HTMLCanvasElement | null = null

  private dockGeometry: { frets: number[]; strings: number[]; noteRadius: number } | null = null

  constructor(
    private readonly layout: FrameLayout,
    private readonly sheet: SheetSource,
    private readonly beats: TimelineBeat[],
    private readonly text: SceneText,
    private readonly options: SceneOptions,
    private readonly palette: Palette,
    private readonly font: string,
    private readonly dock: DockSource | null,
  ) {
    this.changes = rowChanges(beats, sheet.geometry)
    this.span = sheet.contentSpan()
    const shown = options.portrait ? (this.span.right - this.span.left) * layout.sheetView : sheet.width
    this.viewWidth = shown
    this.scale = layout.sheet.width / shown
  }

  /** Sheet y at the top of the sheet area at `time`. */
  private scrollTop(time: number): number {
    return scrollAt(this.changes, time, this.rowTop)
  }

  /** The scroll position that shows a row: its top, or (a score system taller than the frame) the shown track's staff. */
  private readonly rowTop = (row: number): number => {
    const band = this.sheet.bands[row]
    if (band == null) return 0
    const pad = (18 * this.layout.unit) / this.scale
    const view = this.layout.sheet.height / this.scale
    const top = band.top - pad
    if (band.focusBottom + pad <= top + view) return top
    return Math.min(band.focusTop - pad, band.focusBottom + pad - view)
  }

  private visibleRows(time: number): number[] {
    const top = this.scrollTop(time)
    return this.sheet.bandsBetween(top, top + this.layout.sheet.height / this.scale)
  }

  /** Rasterizes the bands the frame at `time` shows (and the row after the playing one). */
  async prepare(time: number): Promise<void> {
    const rows = new Set(this.visibleRows(time))
    const playing = playheadAt(this.beats, time, this.sheet.geometry, this.sheet.barEnd)
    if (playing != null) {
      const next = this.sheet.bands.findIndex((band, row) => band != null && row > playing.row)
      if (next !== -1) rows.add(next)
    }
    for (const row of rows) await this.sheet.band(row, this.scale)
  }

  /** Draws the frame at `time` (seconds from the video start). Frames are drawn in order; `jump` resets the camera. */
  draw(context: CanvasRenderingContext2D, time: number, jump = false): void {
    const { layout, palette } = this
    const card = this.options.titleSeconds
    context.save()
    context.fillStyle = palette.paper
    context.fillRect(0, 0, layout.width, layout.height)
    if (time >= card - 0.5 || card === 0) this.drawSheetFrame(context, time, jump)
    if (time < card) {
      const fade = Math.min(1, Math.max(0, (card - time) / 0.5))
      context.globalAlpha = fade
      this.drawTitleCard(context)
      context.globalAlpha = 1
    }
    context.restore()
    this.lastTime = time
  }

  private drawSheetFrame(context: CanvasRenderingContext2D, time: number, jump: boolean): void {
    const { layout } = this
    const playing = playheadAt(this.beats, time, this.sheet.geometry, this.sheet.barEnd)
    const camera = this.camera(playing?.x ?? this.span.left, time, jump)
    const top = this.scrollTop(time)
    const index = playing?.index ?? -1
    context.save()
    context.beginPath()
    context.rect(layout.sheet.x, layout.sheet.y, layout.sheet.width, layout.sheet.height)
    context.clip()
    this.drawBands(context, time, camera, top)
    if (playing != null) this.drawPlayhead(context, playing.x, playing.row, camera, top)
    context.restore()
    this.drawHeader(context, time)
    if (layout.dock != null && this.dock != null) this.drawDock(context, layout.dock, index)
    // above the neck when there is a fretboard (it would cover the sheet), else in the sheet's corner on paper
    if (this.options.watermark)
      this.drawWatermark(
        context,
        layout.dock != null ? layout.dock.y + 30 * layout.unit : layout.height - 18 * layout.unit,
        layout.dock == null,
      )
  }

  private drawBands(context: CanvasRenderingContext2D, time: number, camera: number, top: number): void {
    const { sheet } = this.layout
    for (const row of this.visibleRows(time)) {
      const band = this.sheet.bands[row]
      const raster = this.sheet.cachedBand(row, this.scale)
      if (band == null || raster == null) continue
      context.drawImage(raster, sheet.x - camera * this.scale, sheet.y + (band.top - top) * this.scale)
    }
  }

  /** The left edge of the shown sheet: fixed in landscape, following the playhead (smoothed) in portrait. */
  private camera(playheadX: number, time: number, jump: boolean): number {
    if (!this.options.portrait) return 0
    const target = cameraTarget(playheadX, this.viewWidth, this.span.left, this.span.right)
    const elapsed = time - this.lastTime
    if (this.cameraX == null || jump || elapsed <= 0 || elapsed > 1) this.cameraX = target
    else this.cameraX += (target - this.cameraX) * (1 - Math.exp(-elapsed / 0.22))
    return this.cameraX
  }

  private drawPlayhead(
    context: CanvasRenderingContext2D,
    x: number,
    row: number,
    camera: number,
    top: number,
  ): void {
    const band = this.sheet.bands[row]
    if (band == null) return
    const { sheet, unit } = this.layout
    const px = sheet.x + (x - camera) * this.scale
    const y0 = sheet.y + (band.playheadTop - top) * this.scale
    const y1 = sheet.y + (band.bottom - 8 - top) * this.scale
    const width = Math.max(2, 4 * unit)
    context.globalAlpha = 0.18
    context.fillStyle = this.palette.playhead
    context.fillRect(px - width * 3, y0, width * 6, y1 - y0)
    context.globalAlpha = 0.85
    context.fillRect(px - width / 2, y0, width, y1 - y0)
    context.globalAlpha = 1
  }

  private drawHeader(context: CanvasRenderingContext2D, time: number): void {
    const { layout, palette, font, text } = this
    const { header, unit } = layout
    const playTime = Math.max(0, time - this.options.titleSeconds)
    const total = Math.max(0, this.options.duration - this.options.titleSeconds)
    // the sheet shows the bar numbers; the header only the time
    const right = `${clock(playTime)} / ${clock(total)}`
    const pad = 36 * unit
    context.fillStyle = palette.paper
    context.fillRect(header.x, header.y, header.width, header.height)
    context.fillStyle = palette.rule
    context.fillRect(
      header.x,
      header.y + header.height - Math.max(1, unit * 2),
      header.width,
      Math.max(1, unit * 2),
    )
    context.textBaseline = 'middle'
    if (this.options.portrait) {
      context.textAlign = 'left'
      context.fillStyle = palette.text
      context.font = `600 ${46 * unit}px ${font}`
      fitText(context, text.title, header.x + pad, header.y + header.height * 0.36, header.width - 2 * pad)
      context.font = `400 ${30 * unit}px ${font}`
      context.fillStyle = palette.muted
      fitText(context, text.artist, header.x + pad, header.y + header.height * 0.72, header.width * 0.55)
      context.textAlign = 'right'
      context.fillText(right, header.x + header.width - pad, header.y + header.height * 0.72)
      return
    }
    context.textAlign = 'right'
    context.font = `400 ${26 * unit}px ${font}`
    context.fillStyle = palette.muted
    context.fillText(right, header.x + header.width - pad, header.y + header.height / 2)
    const rightWidth = context.measureText(right).width
    context.textAlign = 'left'
    context.font = `600 ${30 * unit}px ${font}`
    context.fillStyle = palette.text
    const room = header.width - 3 * pad - rightWidth
    const titleWidth = fitText(context, text.title, header.x + pad, header.y + header.height / 2, room * 0.7)
    if (text.artist) {
      context.font = `400 ${26 * unit}px ${font}`
      context.fillStyle = palette.muted
      fitText(
        context,
        `– ${text.artist}`,
        header.x + pad + titleWidth + 14 * unit,
        header.y + header.height / 2,
        room - titleWidth - 14 * unit,
      )
    }
  }

  private drawTitleCard(context: CanvasRenderingContext2D): void {
    const { layout, palette, font, text } = this
    const { width, height, unit } = layout
    context.fillStyle = palette.paper
    context.fillRect(0, 0, width, height)
    const middle = height * (this.options.portrait ? 0.42 : 0.44)
    context.textAlign = 'center'
    context.textBaseline = 'alphabetic'
    context.fillStyle = palette.text
    context.font = `700 ${(this.options.portrait ? 76 : 88) * unit}px ${font}`
    fitText(context, text.title, width / 2, middle, width - 120 * unit)
    context.fillStyle = palette.accent
    context.fillRect(width / 2 - 60 * unit, middle + 34 * unit, 120 * unit, 6 * unit)
    if (text.artist) {
      context.fillStyle = palette.muted
      context.font = `400 ${46 * unit}px ${font}`
      fitText(context, text.artist, width / 2, middle + 110 * unit, width - 120 * unit)
    }
    if (text.details) {
      context.fillStyle = palette.muted
      context.font = `400 ${30 * unit}px ${font}`
      fitText(context, text.details, width / 2, middle + (text.artist ? 175 : 110) * unit, width - 120 * unit)
    }
    if (this.options.watermark) this.drawWatermark(context, height - 18 * unit, false)
  }

  private drawWatermark(context: CanvasRenderingContext2D, baseline: number, backing: boolean): void {
    const { unit, width } = this.layout
    const text = 'Made with SereneTab'
    const right = width - 24 * unit
    context.save()
    context.font = `600 ${20 * unit}px ${this.font}`
    context.textAlign = 'right'
    context.textBaseline = 'alphabetic'
    if (backing) {
      const textWidth = context.measureText(text).width
      context.fillStyle = this.palette.paper
      context.fillRect(right - textWidth - 10 * unit, baseline - 22 * unit, textWidth + 20 * unit, 30 * unit)
    }
    context.globalAlpha = 0.7
    context.fillStyle = this.palette.muted
    context.fillText(text, right, baseline)
    context.restore()
  }

  private buildDockBackground(rect: Rect): HTMLCanvasElement {
    const { palette, layout } = this
    const { unit } = layout
    const song = this.dock!.song
    const stringCount = song.strings.length
    const frets = dockFretCount(this.dock!.highestFret)
    const canvas = document.createElement('canvas')
    canvas.width = rect.width
    canvas.height = rect.height
    const context = canvas.getContext('2d')!
    context.fillStyle = palette.paper
    context.fillRect(0, 0, rect.width, rect.height)
    // room above for the watermark
    const neckTop = 54 * unit
    const neckBottom = rect.height - 46 * unit
    const left = 90 * unit
    const right = rect.width - 40 * unit
    const fretX = fretPositions(left, right - left, frets)
    const strings = Array.from({ length: stringCount }, (_, index) =>
      // highest string at the top, as a player looks down at the neck
      stringCount === 1
        ? (neckTop + neckBottom) / 2
        : neckTop + ((neckBottom - neckTop) * index) / (stringCount - 1),
    )
    const edge = 14 * unit
    context.fillStyle = palette.wood
    roundRect(context, left, neckTop - edge, right - left, neckBottom - neckTop + 2 * edge, 6 * unit)
    context.fill()
    // inlays
    context.fillStyle = palette.inlay
    const middle = (neckTop + neckBottom) / 2
    const dot = 7 * unit
    for (let fret = 1; fret <= frets; fret += 1) {
      const x = (fretX[fret - 1] + fretX[fret]) / 2
      if (INLAYS.includes(fret)) circle(context, x, middle, dot)
      if (DOUBLE_INLAYS.includes(fret)) {
        circle(context, x, neckTop + (neckBottom - neckTop) * 0.25, dot)
        circle(context, x, neckTop + (neckBottom - neckTop) * 0.75, dot)
      }
    }
    // frets and nut
    context.fillStyle = palette.fret
    for (let fret = 1; fret <= frets; fret += 1)
      context.fillRect(fretX[fret] - unit * 1.5, neckTop - edge, unit * 3, neckBottom - neckTop + 2 * edge)
    context.fillStyle = palette.nut
    context.fillRect(left - 3 * unit, neckTop - edge, 7 * unit, neckBottom - neckTop + 2 * edge)
    // strings, thicker towards the low ones
    strings.forEach((y, index) => {
      const thickness = unit * (1.2 + (1.8 * index) / Math.max(1, stringCount - 1))
      context.fillStyle = index < 2 ? palette.stringBright : palette.string
      context.fillRect(left - 40 * unit, y - thickness / 2, right - left + 40 * unit, thickness)
    })
    // fret numbers under the neck
    context.fillStyle = palette.faint
    context.font = `600 ${18 * unit}px ${this.font}`
    context.textAlign = 'center'
    context.textBaseline = 'middle'
    for (let fret = 1; fret <= frets; fret += 1) {
      if (fret % 2 === 1 || fret === 12)
        context.fillText(String(fret), (fretX[fret - 1] + fretX[fret]) / 2, neckBottom + edge + 18 * unit)
    }
    this.dockGeometry = {
      frets: fretX,
      strings: strings.reverse(), // index by data string (0 = lowest, at the bottom)
      noteRadius: Math.min(22 * unit, ((neckBottom - neckTop) / Math.max(1, stringCount - 1)) * 0.46),
    }
    return canvas
  }

  private drawDock(context: CanvasRenderingContext2D, rect: Rect, index: number): void {
    this.dockBackground ??= this.buildDockBackground(rect)
    context.drawImage(this.dockBackground, rect.x, rect.y)
    const geometry = this.dockGeometry
    const dock = this.dock
    if (geometry == null || dock == null || index < 0) return
    const beat = this.beats[index]
    const position = { blockId: beat.blockId, beatId: beat.beatId }
    const now = beatNotes(dock.song, dock.voiceId, position)
    const next = upcomingBeats(dock.song, dock.voiceId, position, 1)[0]?.notes ?? []
    for (const note of next) this.drawNote(context, rect, geometry, note, false)
    for (const note of now) this.drawNote(context, rect, geometry, note, true)
  }

  private drawNote(
    context: CanvasRenderingContext2D,
    rect: Rect,
    geometry: { frets: number[]; strings: number[]; noteRadius: number },
    note: DockNote,
    sounding: boolean,
  ): void {
    const { frets, strings, noteRadius } = geometry
    const y = strings[note.string]
    if (y == null || note.neckFret >= frets.length) return
    const x =
      note.neckFret === 0
        ? frets[0] - 34 * this.layout.unit
        : (frets[note.neckFret - 1] + frets[note.neckFret]) / 2
    const cx = rect.x + x
    const cy = rect.y + y
    if (sounding) {
      context.fillStyle = this.palette.note
      circle(context, cx, cy, noteRadius)
      context.fillStyle = this.palette.paper
      context.font = `700 ${noteRadius * 1.05}px ${this.font}`
      context.textAlign = 'center'
      context.textBaseline = 'middle'
      context.fillText(String(note.neckFret), cx, cy + noteRadius * 0.05)
    } else {
      context.strokeStyle = this.palette.next
      context.lineWidth = Math.max(2, noteRadius * 0.2)
      context.beginPath()
      context.arc(cx, cy, noteRadius * 0.85, 0, Math.PI * 2)
      context.stroke()
    }
  }

  release(): void {
    this.dockBackground = null
  }
}

function circle(context: CanvasRenderingContext2D, x: number, y: number, radius: number): void {
  context.beginPath()
  context.arc(x, y, radius, 0, Math.PI * 2)
  context.fill()
}

function roundRect(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void {
  context.beginPath()
  context.moveTo(x + radius, y)
  context.arcTo(x + width, y, x + width, y + height, radius)
  context.arcTo(x + width, y + height, x, y + height, radius)
  context.arcTo(x, y + height, x, y, radius)
  context.arcTo(x, y, x + width, y, radius)
  context.closePath()
}

/** Draws `text` cut to `maxWidth` with an ellipsis; returns the drawn width. */
function fitText(
  context: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
): number {
  let shown = text
  if (maxWidth <= 0) return 0
  while (shown.length > 1 && context.measureText(shown).width > maxWidth) shown = `${shown.slice(0, -2)}…`
  context.fillText(shown, x, y)
  return context.measureText(shown).width
}
