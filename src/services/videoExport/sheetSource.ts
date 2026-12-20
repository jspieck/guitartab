import Song from '../../stores/song'
import { scoreSystems } from '../../stores/scoreViewState'
import { tabLayout } from '../../stores/tabLayoutState'
import { getTrackRenderLayout } from '../../stores/tabRenderLayout'
import { scoreTrackIds, scoreVoiceOf } from '../editor/scoreLayout'
import renderBridge from '../editor/renderBridge'
import { composeFullTabExportSvg } from '../pdfExport'
import type { BeatGeometry, TimelineBeat } from './videoTimeline'

/**
 * The sheet as the video draws it: the white-paper export of the whole tab (tab, classical
 * staff, everything the PDF shows, composed once), cut into row bands that are rasterized
 * when a frame first needs them (a few kept), plus where the playhead stands on each beat.
 * Everything is in the coordinates of the tab SVG.
 */

export interface SheetBand {
  /** the band's top (annotation lanes included) and bottom */
  top: number
  bottom: number
  /** where the playhead starts: just above the top string (the system's top staff in the score view) */
  playheadTop: number
  /** the shown track's staff in it (the score view's system can be taller than the frame) */
  focusTop: number
  focusBottom: number
}

/** rasterized bands kept (a frame shows three or four) */
const CACHE_SIZE = 8

function contentOffset(): { x: number; y: number } {
  const content = document.querySelector('.guitar-tab-view .tab-svg > g')
  const match = /translate\(\s*([-\d.]+)[ ,]+([-\d.]+)/.exec(content?.getAttribute('transform') ?? '')
  return match ? { x: Number(match[1]), y: Number(match[2]) } : { x: 0, y: 0 }
}

/** The shown rows (score view: systems) by row id, in tab SVG coordinates. */
function sheetBands(trackId: number, voiceId: number, offsetY: number): (SheetBand | undefined)[] {
  const own = getTrackRenderLayout(trackId, voiceId)?.rowLayouts ?? []
  const shown = scoreTrackIds()
  if (shown != null) {
    // a track's rows in the score view are numbered by system
    const staves = shown.map(
      (id) => getTrackRenderLayout(id, scoreVoiceOf(id, trackId, voiceId))?.rowLayouts ?? [],
    )
    return scoreSystems.map(({ top, bottom }, system) => {
      const firstStrings = Math.min(...staves.map((rows) => rows[system]?.yOffset ?? Infinity))
      const staff = own[system]
      return {
        top: offsetY + top - 14,
        bottom: offsetY + bottom + 12,
        playheadTop: offsetY + (Number.isFinite(firstStrings) ? firstStrings : top) - 5,
        focusTop: offsetY + (staff != null ? (staff.top ?? staff.yOffset - 20) : top),
        focusBottom: offsetY + (staff != null ? staff.yOffset + staff.height : bottom),
      }
    })
  }
  return own.map((row) => {
    if (row == null) return undefined
    const top = offsetY + (row.top ?? row.yOffset - 20)
    const bottom = offsetY + row.yOffset + row.height
    return { top, bottom, playheadTop: offsetY + row.yOffset - 5, focusTop: top, focusBottom: bottom }
  })
}

function translateY(element: Element): number {
  const match = /translate\(\s*[-\d.]+[ ,]+([-\d.]+)/.exec(element.getAttribute('transform') ?? '')
  return match ? Number(match[1]) : 0
}

/**
 * A standalone SVG of one band: the fonts, the paper, the tab layer with only this row's
 * `.tab-row` groups (the header and labels are small and clipped away), and the classical
 * staves near it. Much smaller to parse than the whole sheet once per band.
 */
function bandSvg(
  source: SVGSVGElement,
  width: number,
  band: SheetBand,
  rowId: number,
  scale: number,
): string {
  const root = source.cloneNode(false) as SVGSVGElement
  const height = band.bottom - band.top
  root.setAttribute('viewBox', `0 ${band.top} ${width} ${height}`)
  root.setAttribute('width', String(Math.round(width * scale)))
  root.setAttribute('height', String(Math.round(height * scale)))
  let rows = 0
  for (const child of Array.from(source.children)) {
    if (child.classList.contains('tab-export-layer')) {
      const layer = child.cloneNode(false) as Element
      for (const group of Array.from(child.children)) {
        const content = group.cloneNode(false) as Element
        for (const part of Array.from(group.children)) {
          if (part.classList.contains('tab-row')) {
            if (part.getAttribute('data-row-id') !== String(rowId)) continue
            rows += 1
          }
          content.appendChild(part.cloneNode(true))
        }
        layer.appendChild(content)
      }
      root.appendChild(layer)
    } else if (child.classList.contains('classical-export-layer')) {
      const top = translateY(child)
      if (top < band.bottom && top > band.top - 400) root.appendChild(child.cloneNode(true))
    } else root.appendChild(child.cloneNode(true))
  }
  if (rows === 0) {
    // not the structure expected: the whole sheet, cut by the viewBox
    const whole = source.cloneNode(true) as SVGSVGElement
    for (const name of ['viewBox', 'width', 'height']) whole.setAttribute(name, root.getAttribute(name)!)
    return new XMLSerializer().serializeToString(whole)
  }
  return new XMLSerializer().serializeToString(root)
}

async function rasterize(markup: string, width: number, height: number): Promise<HTMLCanvasElement> {
  const url = URL.createObjectURL(new Blob([markup], { type: 'image/svg+xml;charset=utf-8' }))
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    canvas.getContext('2d')!.drawImage(image, 0, 0, width, height)
    return canvas
  } finally {
    URL.revokeObjectURL(url)
  }
}

export class SheetSource {
  private readonly cache = new Map<string, HTMLCanvasElement>()

  private readonly geometryCache = new Map<string, BeatGeometry | null>()

  private constructor(
    private readonly svg: SVGSVGElement,
    readonly width: number,
    readonly height: number,
    readonly bands: (SheetBand | undefined)[],
    private readonly offset: { x: number; y: number },
    readonly trackId: number,
    readonly voiceId: number,
  ) {}

  /** Composes the sheet (mounts every row once, as the PDF export does). Null without a tab view. */
  static async create(): Promise<SheetSource | null> {
    const trackId = Song.currentTrackId
    const voiceId = Song.currentVoiceId
    const offset = contentOffset()
    const composed = await composeFullTabExportSvg()
    if (composed == null) return null
    const bands = sheetBands(trackId, voiceId, offset.y)
    if (!bands.some((band) => band != null)) return null
    return new SheetSource(composed.svg, composed.width, composed.height, bands, offset, trackId, voiceId)
  }

  /** The band's raster at `scale` (sheet units to pixels), drawn when first asked for. */
  async band(rowId: number, scale: number): Promise<HTMLCanvasElement | null> {
    const band = this.bands[rowId]
    if (band == null) return null
    const key = `${rowId}@${scale.toFixed(4)}`
    const cached = this.cache.get(key)
    if (cached != null) {
      // most recently used last
      this.cache.delete(key)
      this.cache.set(key, cached)
      return cached
    }
    const width = Math.round(this.width * scale)
    const height = Math.round((band.bottom - band.top) * scale)
    const canvas = await rasterize(bandSvg(this.svg, this.width, band, rowId, scale), width, height)
    this.cache.set(key, canvas)
    while (this.cache.size > CACHE_SIZE) this.cache.delete(this.cache.keys().next().value as string)
    return canvas
  }

  /** The cached raster, if any (drawing a frame never waits). */
  cachedBand(rowId: number, scale: number): HTMLCanvasElement | null {
    return this.cache.get(`${rowId}@${scale.toFixed(4)}`) ?? null
  }

  /** Row ids whose band overlaps sheet y `top`…`bottom`. */
  bandsBetween(top: number, bottom: number): number[] {
    const ids: number[] = []
    this.bands.forEach((band, rowId) => {
      if (band != null && band.bottom > top && band.top < bottom) ids.push(rowId)
    })
    return ids
  }

  rowOf(blockId: number): number | null {
    return tabLayout.blockToRow[this.trackId]?.[this.voiceId]?.[blockId]?.rowId ?? null
  }

  /** The playhead on a beat (the middle of the app's 2 px playhead) and its row. */
  readonly geometry = (beat: Pick<TimelineBeat, 'blockId' | 'beatId'>): BeatGeometry | null => {
    const key = `${beat.blockId}:${beat.beatId}`
    if (this.geometryCache.has(key)) return this.geometryCache.get(key)!
    const row = this.rowOf(beat.blockId)
    const result =
      row == null || this.bands[row] == null
        ? null
        : {
            x:
              this.offset.x +
              renderBridge.getPlayheadXInRow(this.trackId, this.voiceId, beat.blockId, beat.beatId) +
              1,
            row,
          }
    this.geometryCache.set(key, result)
    return result
  }

  /** The right edge of a bar. */
  readonly barEnd = (blockId: number): number =>
    this.offset.x +
    renderBridge.getBlockX(this.trackId, this.voiceId, blockId) +
    renderBridge.getBlockWidth(this.trackId, this.voiceId, blockId)

  /** The left and right edge of the drawn rows (for the portrait view's camera). */
  contentSpan(): { left: number; right: number } {
    const width = renderBridge.getRowWidth(this.trackId, this.voiceId)
    return { left: Math.max(0, this.offset.x - 30), right: Math.min(this.width, this.offset.x + width + 10) }
  }

  release(): void {
    this.cache.clear()
    this.geometryCache.clear()
  }
}
