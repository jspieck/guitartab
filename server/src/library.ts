import crypto from 'node:crypto'
import { Op, type Transaction } from 'sequelize'
import type {
  LibraryRevision as RevisionView,
  LibrarySongMeta,
  LibraryUsage,
} from '../../src/types/backendApi'
import { inspectGtBytes, type GtSummary } from '../../src/utils/gtDocument'
import type { ServerConfig } from './config'
import type { Database, LibraryRevision, LibrarySong } from './db'

/**
 * The song library (Big win 48): each song is a row of metadata plus its versions; the content
 * of the newest version is the song. Title, artist and track count always come from the file
 * (checked with the app's own .gt reader, `utils/gtDocument.ts`), never from the client.
 */

export function songView(song: LibrarySong): LibrarySongMeta {
  let tags: string[] = []
  try {
    const parsed = JSON.parse(song.tags) as unknown
    if (Array.isArray(parsed)) tags = parsed.filter((tag): tag is string => typeof tag === 'string')
  } catch {
    tags = []
  }
  return {
    id: song.id,
    title: song.title,
    artist: song.artist,
    trackCount: song.trackCount,
    folder: song.folder,
    tags,
    revision: song.revision,
    sizeBytes: song.sizeBytes,
    createdAt: new Date(song.createdAt).toISOString(),
    updatedAt: new Date(song.updatedAt).toISOString(),
    deletedAt: song.deletedAt ? new Date(song.deletedAt).toISOString() : null,
  }
}

export function revisionView(revision: LibraryRevision): RevisionView {
  return {
    revision: revision.revision,
    sizeBytes: revision.sizeBytes,
    device: revision.device,
    createdAt: new Date(revision.createdAt).toISOString(),
  }
}

export async function usageOf(db: Database, config: ServerConfig, userId: string): Promise<LibraryUsage> {
  const where = { userId, deletedAt: null }
  const [songs, bytes] = await Promise.all([
    db.LibrarySong.count({ where }),
    db.LibrarySong.sum('sizeBytes', { where }),
  ])
  return {
    songs,
    bytes: Number(bytes) || 0,
    maxSongs: config.library.maxSongs,
    maxBytes: config.library.maxBytes,
  }
}

/** Base64 → bytes, or null for anything that isn't clean base64. */
export function decodeBase64(data: string): Buffer | null {
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(data) || data.length % 4 !== 0) return null
  return Buffer.from(data, 'base64')
}

/** The upload as bytes and what the reader found in it, or null when it isn't a .gt song. */
export function readUpload(data: string): { bytes: Buffer; summary: GtSummary } | null {
  const bytes = decodeBase64(data)
  if (!bytes || bytes.length === 0) return null
  const summary = inspectGtBytes(new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.length))
  return summary ? { bytes, summary } : null
}

export function fallbackTitle(summary: GtSummary): string {
  return summary.title || 'Untitled'
}

export async function latestRevision(db: Database, song: LibrarySong): Promise<LibraryRevision | null> {
  return db.LibraryRevision.findOne({ where: { songId: song.id, revision: song.revision } })
}

/** Adds a version and drops the ones beyond LIBRARY_REVISIONS_KEPT. */
export async function addRevision(
  db: Database,
  config: ServerConfig,
  song: LibrarySong,
  revision: number,
  bytes: Buffer,
  device: string,
  transaction: Transaction,
): Promise<void> {
  await db.LibraryRevision.create(
    { songId: song.id, revision, data: bytes, sizeBytes: bytes.length, device },
    { transaction },
  )
  await db.LibraryRevision.destroy({
    where: { songId: song.id, revision: { [Op.lte]: revision - config.library.revisionsKept } },
    transaction,
  })
}

export function newSongId(): string {
  return crypto.randomUUID()
}

export function cleanTags(tags: string[] | undefined): string {
  const unique = [...new Set((tags ?? []).map((tag) => tag.trim()).filter(Boolean))]
  return JSON.stringify(unique)
}

/** A file name for the export zip: the title without characters file systems refuse. */
export function safeFileName(title: string): string {
  const cleaned = Array.from(title, (char) => (char.charCodeAt(0) < 32 ? '_' : char))
    .join('')
    .replace(/[\\/:*?"<>|]/g, '_')
    .replace(/^\.+/, '')
    .trim()
    .slice(0, 80)
  return cleaned || 'Untitled'
}
