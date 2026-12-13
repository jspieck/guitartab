import LZString from 'lz-string'

/**
 * Reads a .gt file without loading it into the editor (Big win 48): the server checks every
 * library upload with it and takes the title, artist and track count from the file itself.
 * Pure (no stores, no DOM), so the server bundle can import it.
 *
 * A .gt file is LZ-compressed text: six JSON parts joined by `%%%` (song description, measures,
 * bar metadata, tracks, playback instruments, drum map), optionally a seventh (practice memory).
 */

export interface GtSummary {
  title: string
  artist: string
  trackCount: number
  /** Length of the decompressed text (characters). */
  textLength: number
}

const PART_LIMITER = '%%%'
const SONG_PARTS = 6
/** Decompressed text above this is refused (a 500-bar, 8-track song is about 3 MB). */
export const GT_MAX_TEXT_LENGTH = 40 * 1024 * 1024

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

function textField(value: unknown, max = 200): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : ''
}

/** The document text of .gt bytes, or null when they aren't one. */
export function decompressGtBytes(bytes: Uint8Array): string | null {
  if (bytes.length === 0 || bytes.length % 2 !== 0) return null
  try {
    const text = LZString.decompressFromUint8Array(bytes)
    return text || null
  } catch {
    return null
  }
}

/** Title, artist and tracks of a .gt document's text, or null when its structure is wrong. */
export function inspectGtText(text: string): GtSummary | null {
  if (text.length > GT_MAX_TEXT_LENGTH) return null
  const parts = text.split(PART_LIMITER)
  if (parts.length < SONG_PARTS || parts.length > SONG_PARTS + 1) return null
  const description = parseJson(parts[0])
  if (description == null || typeof description !== 'object' || Array.isArray(description)) return null
  const trackCount = songShapeTrackCount(parts)
  if (trackCount == null) return null
  const info = description as Record<string, unknown>
  return {
    title: textField(info.title),
    artist: textField(info.artist) || textField(info.author),
    trackCount,
    textLength: text.length,
  }
}

/** The number of tracks when bars, bar metadata and tracks fit together, else null. */
function songShapeTrackCount(parts: string[]): number | null {
  const measures = parseJson(parts[1])
  const measureMeta = parseJson(parts[2])
  const tracks = parseJson(parts[3])
  if (!Array.isArray(measures) || !Array.isArray(measureMeta) || !Array.isArray(tracks)) return null
  if (tracks.length === 0 || measures.length !== tracks.length) return null
  if (!measures.every((bars) => Array.isArray(bars) && bars.length === measureMeta.length)) return null
  if (parseJson(parts[4]) === undefined || parseJson(parts[5]) === undefined) return null
  return tracks.length
}

export function inspectGtBytes(bytes: Uint8Array): GtSummary | null {
  const text = decompressGtBytes(bytes)
  return text == null ? null : inspectGtText(text)
}
