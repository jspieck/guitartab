import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { Op, type Transaction, type WhereOptions } from 'sequelize'
import type { ShareMeta, ShareView } from '../../src/types/backendApi'
import type { ServerConfig } from './config'
import type { Database, LibrarySong, Share } from './db'

/**
 * Short share links (Big win 49). A share is a random id for one library song; `/s/<id>`
 * shows the song's newest version read-only. Revoking deletes the row, so the id never works
 * again; an expired or taken-down share stays (the page can say why it doesn't open) until the
 * retention job removes it.
 */

/** 12 random bytes as base64url: 16 characters, 96 bits (not guessable, short enough to type). */
export function newShareId(): string {
  return crypto.randomBytes(12).toString('base64url')
}

export function shareView(share: Share): ShareMeta {
  return {
    id: share.id,
    songId: share.songId,
    ...viewOptions(share),
    expiresAt: share.expiresAt ? new Date(share.expiresAt).toISOString() : null,
    takenDownAt: share.takenDownAt ? new Date(share.takenDownAt).toISOString() : null,
    views: share.views,
    previewRevision: share.previewRevision ?? null,
    createdAt: new Date(share.createdAt).toISOString(),
  }
}

export function viewOptions(share: Share): ShareView {
  return {
    bar: share.bar,
    loop:
      share.loopStart != null && share.loopEnd != null
        ? { start: share.loopStart, end: share.loopEnd }
        : null,
    speed: share.speed,
  }
}

export type ShareState = 'open' | 'expired' | 'taken-down' | 'missing'

/**
 * Whether a share opens. A share of a deleted song is "missing": deleting a song removes its
 * shares, but a tombstone could still be found between the two writes.
 */
export function shareState(share: Share | null, song: LibrarySong | null, now = Date.now()): ShareState {
  if (!share || !song || song.deletedAt) return 'missing'
  if (share.takenDownAt) return 'taken-down'
  if (share.expiresAt && new Date(share.expiresAt).getTime() <= now) return 'expired'
  return 'open'
}

/** The share and its song (no content). */
export async function findShare(
  db: Database,
  id: string,
): Promise<{ share: Share | null; song: LibrarySong | null }> {
  const share = await db.Share.findByPk(id)
  const song = share ? await db.LibrarySong.findByPk(share.songId) : null
  return { share, song }
}

/** Deletes shares (and their reports) matching `where`. */
export async function deleteShares(
  db: Database,
  where: WhereOptions<Share>,
  transaction?: Transaction,
): Promise<number> {
  const ids = (await db.Share.findAll({ where, attributes: ['id'], transaction })).map((share) => share.id)
  if (ids.length === 0) return 0
  await db.ShareReport.destroy({ where: { shareId: ids }, transaction })
  return db.Share.destroy({ where: { id: ids }, transaction })
}

/** Shares that still open for a song or user (for the limits). */
export function liveShareWhere(now = new Date()): WhereOptions<Share> {
  return {
    takenDownAt: null,
    [Op.or]: [{ expiresAt: null }, { expiresAt: { [Op.gt]: now } }],
  } as WhereOptions<Share>
}

/** The kind of image the bytes are, by their signature; null for anything else. */
export function imageType(bytes: Buffer): 'image/png' | 'image/jpeg' | null {
  if (
    bytes.length > 8 &&
    bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  )
    return 'image/png'
  if (bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg'
  return null
}

// ---------------------------------------------------------------------------------------------
// The page: index.html with the song's title, description and preview image for link previews.

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`)
}

export interface SharePageInfo {
  url: string
  title: string
  description: string
  image: string
  imageAlt: string
}

/** The texts of a share's link preview. */
export function sharePageInfo(
  config: Pick<ServerConfig, 'publicUrl'>,
  shareId: string,
  state: ShareState,
  song: Pick<LibrarySong, 'title' | 'artist' | 'trackCount'> | null,
  share: Pick<Share, 'previewData' | 'previewRevision'> | null,
): SharePageInfo {
  const base = config.publicUrl
  const url = `${base}/s/${shareId}`
  const fallbackImage = `${base}/og-image.png`
  if (state !== 'open' || !song) {
    const why =
      state === 'expired'
        ? 'This shared song has expired.'
        : state === 'taken-down'
          ? 'This shared song is no longer available.'
          : 'This link does not exist or was turned off.'
    return {
      url,
      title: 'Shared song',
      description: why,
      image: fallbackImage,
      imageAlt: 'SereneTab',
    }
  }
  const title = song.artist ? `${song.title} – ${song.artist}` : song.title
  const tracks = song.trackCount === 1 ? '1 track' : `${song.trackCount} tracks`
  const hasImage = Boolean(share?.previewData)
  return {
    url,
    title,
    description: `Guitar tab, ${tracks}. Play it, loop it and slow it down in SereneTab, in your browser.`,
    image: hasImage ? `${url}/preview?v=${share?.previewRevision ?? 0}` : fallbackImage,
    imageAlt: `The first bars of ${song.title} as guitar tab`,
  }
}

const HEAD_TAGS_TO_REPLACE = [
  /<title>[\s\S]*?<\/title>\s*/i,
  /<meta\s+name="description"[^>]*>\s*/gi,
  /<meta\s+property="og:(title|description|image|image:alt|url|type)"[^>]*>\s*/gi,
  /<meta\s+name="twitter:(image|title|description)"[^>]*>\s*/gi,
  /<link\s+rel="canonical"[^>]*>\s*/gi,
  /<meta\s+name="robots"[^>]*>\s*/gi,
]

/**
 * index.html for a share page: the site's head tags for title, description, image and canonical
 * address are replaced by the song's, the page is kept out of search engines (shares are
 * unlisted), and relative links become root-relative (the page lives at `/s/<id>`).
 */
export function renderSharePage(indexHtml: string, info: SharePageInfo): string {
  let html = indexHtml
  for (const pattern of HEAD_TAGS_TO_REPLACE) html = html.replace(pattern, '')
  const e = escapeHtml
  const tags = [
    `<title>${e(info.title)} – SereneTab</title>`,
    `<meta name="description" content="${e(info.description)}" />`,
    `<meta name="robots" content="noindex" />`,
    `<link rel="canonical" href="${e(info.url)}" />`,
    `<meta property="og:type" content="music.song" />`,
    `<meta property="og:url" content="${e(info.url)}" />`,
    `<meta property="og:title" content="${e(info.title)}" />`,
    `<meta property="og:description" content="${e(info.description)}" />`,
    `<meta property="og:image" content="${e(info.image)}" />`,
    `<meta property="og:image:alt" content="${e(info.imageAlt)}" />`,
    `<meta name="twitter:title" content="${e(info.title)}" />`,
    `<meta name="twitter:description" content="${e(info.description)}" />`,
    `<meta name="twitter:image" content="${e(info.image)}" />`,
  ].join('\n    ')
  html = html.replace(/<head>/i, `<head>\n    ${tags}`)
  // `href="privacy.html"` → `href="/privacy.html"` (not `/…`, `#…`, `https:` or `mailto:`).
  return html.replace(/(\s(?:href|src))="(?![/#]|[a-z][a-z0-9+.-]*:)/gi, '$1="/')
}

/** index.html from the static folder, read again only when the file changes (a deploy). */
export function indexHtmlReader(staticDir: string): () => string | null {
  let cached: { mtimeMs: number; html: string } | null = null
  return () => {
    if (!staticDir) return null
    const file = path.join(staticDir, 'index.html')
    try {
      const { mtimeMs } = fs.statSync(file)
      if (cached?.mtimeMs !== mtimeMs) cached = { mtimeMs, html: fs.readFileSync(file, 'utf8') }
      return cached.html
    } catch {
      return null
    }
  }
}
