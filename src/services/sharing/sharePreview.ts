import { nextTick } from 'vue'
import { layoutModeState, phoneMusic } from '../../stores/layoutModeState'
import { composeFullTabExportSvg } from '../pdfExport'

/**
 * The link preview of a share link (Big win 49): the top of the tab (title and the first row)
 * as a 1200 × 630 image, the size WhatsApp, Discord and the like show. The server can't draw a
 * tab, so the owner's editor draws it from the SVG export when the link is made.
 */

export const PREVIEW_WIDTH = 1200
export const PREVIEW_HEIGHT = 630
/** Larger PNGs are sent as JPEG (some chat apps skip big preview images). */
const PNG_MAX_BYTES = 300 * 1024
/** The export is white paper, as the PDF. */
const PAPER_COLOR = '#ffffff'

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('The tab could not be drawn as an image'))
    image.src = src
  })
}

function canvasBytes(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Uint8Array | null> {
  return new Promise((resolve) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) return resolve(null)
        void blob.arrayBuffer().then((buffer) => resolve(new Uint8Array(buffer)))
      },
      type,
      quality,
    )
  })
}

/** The source region that fills the preview's width: as tall as the preview's aspect needs. */
export function previewCrop(width: number, height: number): { width: number; height: number; scale: number } {
  const scale = PREVIEW_WIDTH / Math.max(1, width)
  return { width, height: Math.min(height, Math.ceil(PREVIEW_HEIGHT / scale)), scale }
}

/** PNG (or JPEG when large) bytes of the open song's first row; null when there is no tab to draw. */
export async function captureTabPreview(): Promise<Uint8Array | null> {
  if (!phoneMusic()) return drawTabPreview()
  // On a phone the tab has no title; the preview needs it.
  layoutModeState.paper = true
  try {
    await nextTick()
    return await drawTabPreview()
  } finally {
    layoutModeState.paper = false
  }
}

async function drawTabPreview(): Promise<Uint8Array | null> {
  const width = document.querySelector('.guitar-tab-view .tab-svg')?.getAttribute('width')
  const sheetWidth = Number(width) || PREVIEW_WIDTH
  const crop = previewCrop(sheetWidth, Number.POSITIVE_INFINITY)
  const composed = await composeFullTabExportSvg({ maxHeight: crop.height })
  if (!composed) return null
  // A data URL as in the PDF export: a canvas that drew it can still be read back.
  const image = await loadImage(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(composed.svgMarkup)}`)
  const canvas = document.createElement('canvas')
  canvas.width = PREVIEW_WIDTH
  canvas.height = PREVIEW_HEIGHT
  const context = canvas.getContext('2d')
  if (!context) return null
  context.fillStyle = PAPER_COLOR
  context.fillRect(0, 0, PREVIEW_WIDTH, PREVIEW_HEIGHT)
  const { scale } = previewCrop(composed.width, composed.height)
  const sourceHeight = Math.min(composed.height, PREVIEW_HEIGHT / scale)
  context.drawImage(image, 0, 0, composed.width, sourceHeight, 0, 0, PREVIEW_WIDTH, sourceHeight * scale)
  const png = await canvasBytes(canvas, 'image/png')
  if (png && png.length <= PNG_MAX_BYTES) return png
  return canvasBytes(canvas, 'image/jpeg', 0.85)
}
