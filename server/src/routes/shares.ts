import express, { Router, type Response } from 'express'
import Joi from 'joi'
import { Op } from 'sequelize'
import {
  SHARE_ID_PATTERN,
  SHARE_LIMITS,
  type ShareCreatePayload,
  type SharedSongResponse,
  type SharePreviewPayload,
  type ShareReportPayload,
} from '../../../src/types/backendApi'
import { currentUser, requireUser } from '../auth'
import type { ServerConfig } from '../config'
import type { Database, Share } from '../db'
import { rateLimit, sendError } from '../http'
import { decodeBase64, latestRevision } from '../library'
import {
  deleteShares,
  findShare,
  imageType,
  indexHtmlReader,
  liveShareWhere,
  newShareId,
  renderSharePage,
  sharePageInfo,
  shareState,
  shareView,
  viewOptions,
  type ShareState,
} from '../shares'

/**
 * Share links (Big win 49):
 * - `/api/shares` (signed in): the owner lists, creates, changes and deletes links to their
 *   library songs and uploads the preview image. ("Save a copy" in the viewer saves the editor's
 *   song like any other, so a viewer's own edits are in the copy.)
 * - `/api/public/shares` (anyone): read a shared song, report it.
 * - `/s/:id` (anyone, not under /api): the page, i.e. index.html with the song's link-preview tags,
 *   and `/s/:id/preview`, the preview image.
 */

const DAY_MS = 24 * 60 * 60 * 1000
const MAX_BAR = 100_000

const bar = Joi.number().integer().min(0).max(MAX_BAR).allow(null)
const viewFields = {
  bar,
  loop: Joi.object({
    start: Joi.number().integer().min(0).max(MAX_BAR).required(),
    end: Joi.number().integer().min(Joi.ref('start')).max(MAX_BAR).required(),
  }).allow(null),
  speed: Joi.number().integer().min(SHARE_LIMITS.speedMin).max(SHARE_LIMITS.speedMax).allow(null),
  expiresInDays: Joi.number().integer().min(1).max(SHARE_LIMITS.maxDays).allow(null),
}
const createSchema = Joi.object<ShareCreatePayload & { songId: string }>({
  songId: Joi.string().max(36).required(),
  ...viewFields,
})
const patchSchema = Joi.object<ShareCreatePayload>(viewFields).min(1)
const listSchema = Joi.object({ songId: Joi.string().max(36) })
const previewSchema = Joi.object<SharePreviewPayload>({
  data: Joi.string()
    .max(Math.ceil((SHARE_LIMITS.previewBytes * 4) / 3) + 4)
    .required(),
  revision: Joi.number().integer().min(0).required(),
})
const reportSchema = Joi.object<ShareReportPayload>({
  reason: Joi.string().valid('copyright', 'abuse', 'other').required(),
  message: Joi.string().trim().min(1).max(SHARE_LIMITS.reportMessage).required(),
  contact: Joi.string().trim().allow('').max(SHARE_LIMITS.reportContact).default(''),
})

function viewColumns(value: ShareCreatePayload): Partial<Share> {
  const columns: Partial<Share> = {}
  if (value.bar !== undefined) columns.bar = value.bar
  if (value.loop !== undefined) {
    columns.loopStart = value.loop?.start ?? null
    columns.loopEnd = value.loop?.end ?? null
  }
  if (value.speed !== undefined) columns.speed = value.speed
  if (value.expiresInDays !== undefined)
    columns.expiresAt = value.expiresInDays ? new Date(Date.now() + value.expiresInDays * DAY_MS) : null
  return columns
}

function validId(id: string): boolean {
  return SHARE_ID_PATTERN.test(id)
}

/** A share's owner only; anything else is 404 like a missing link. */
async function ownShare(db: Database, res: Response, id: string): Promise<Share | null> {
  const share = validId(id) ? await db.Share.findOne({ where: { id, userId: currentUser(res).id } }) : null
  if (!share) sendError(res, 404, 'NOT_FOUND')
  return share
}

function sendClosed(res: Response, state: Exclude<ShareState, 'open'>): void {
  if (state === 'missing') return sendError(res, 404, 'NOT_FOUND')
  sendError(res, 410, state === 'expired' ? 'SHARE_EXPIRED' : 'SHARE_TAKEN_DOWN')
}

export function shareRoutes(db: Database, config: ServerConfig): Router {
  const router = Router()
  const json = express.json({ limit: '4kb' })
  const writes = rateLimit({ windowMs: 60 * 1000, max: 30 * config.rateLimitScale })
  router.use(requireUser(db))
  ownerRoutes(router, db, json, writes)
  previewRoute(router, db, writes)
  return router
}

function ownerRoutes(router: Router, db: Database, json: express.Handler, writes: express.Handler): void {
  router.get('/', async (req, res) => {
    const { value, error } = listSchema.validate(req.query)
    if (error) return sendError(res, 400, 'VALIDATION_INVALID')
    const where: Record<string, unknown> = { userId: currentUser(res).id }
    if (value.songId) where.songId = value.songId
    const shares = await db.Share.findAll({ where, order: [['createdAt', 'DESC']] })
    res.json({ shares: shares.map(shareView) })
  })

  router.post('/', writes, json, async (req, res) => {
    const { value, error } = createSchema.validate(req.body)
    if (error) return sendError(res, 400, 'VALIDATION_INVALID')
    const userId = currentUser(res).id
    const song = await db.LibrarySong.findOne({ where: { id: value.songId, userId, deletedAt: null } })
    if (!song) return sendError(res, 404, 'NOT_FOUND')
    // A song whose link was taken down after a report can't be shared again (until the site
    // owner restores that link).
    if (await db.Share.count({ where: { songId: song.id, takenDownAt: { [Op.ne]: null } } }))
      return sendError(res, 403, 'SHARE_BLOCKED')
    const live = liveShareWhere()
    const [forSong, forUser] = await Promise.all([
      db.Share.count({ where: { ...live, songId: song.id } }),
      db.Share.count({ where: { userId } }),
    ])
    if (forSong >= SHARE_LIMITS.perSong || forUser >= SHARE_LIMITS.perUser)
      return sendError(res, 409, 'SHARE_LIMIT')
    const share = await db.Share.create({
      id: newShareId(),
      userId,
      songId: song.id,
      bar: null,
      loopStart: null,
      loopEnd: null,
      speed: null,
      expiresAt: null,
      ...viewColumns(value),
    })
    res.status(201).json({ share: shareView(share) })
  })

  router.patch('/:id', writes, json, async (req, res) => {
    const { value, error } = patchSchema.validate(req.body)
    if (error) return sendError(res, 400, 'VALIDATION_INVALID')
    const share = await ownShare(db, res, String(req.params.id))
    if (!share) return
    await share.update(viewColumns(value))
    res.json({ share: shareView(share) })
  })

  /** Turns the link off for good: the id is gone, so it can never open again. */
  router.delete('/:id', writes, async (req, res) => {
    const share = await ownShare(db, res, String(req.params.id))
    if (!share) return
    await deleteShares(db, { id: share.id })
    res.status(204).end()
  })
}

/** The preview image, drawn by the owner's editor (the server can't draw a tab). */
function previewRoute(router: Router, db: Database, writes: express.Handler): void {
  const json = express.json({ limit: `${Math.ceil((SHARE_LIMITS.previewBytes * 4) / 3 / 1024) + 8}kb` })
  router.put('/:id/preview', writes, json, async (req, res) => {
    const { value, error } = previewSchema.validate(req.body)
    if (error) return sendError(res, 400, 'VALIDATION_INVALID')
    const share = await ownShare(db, res, String(req.params.id))
    if (!share) return
    const bytes = decodeBase64(value.data)
    const type = bytes ? imageType(bytes) : null
    if (!bytes || !type) return sendError(res, 400, 'VALIDATION_INVALID')
    if (bytes.length > SHARE_LIMITS.previewBytes) return sendError(res, 413, 'PAYLOAD_TOO_LARGE')
    await share.update({ previewData: bytes, previewType: type, previewRevision: value.revision })
    res.json({ share: shareView(share) })
  })
}

/** What anyone with the link may do: read the song, report it. No session needed. */
export function publicShareRoutes(db: Database, config: ServerConfig): Router {
  const router = Router()
  const reads = rateLimit({ windowMs: 60 * 1000, max: 60 * config.rateLimitScale })
  const reports = rateLimit({ windowMs: 60 * 60 * 1000, max: 5 * config.rateLimitScale })

  router.get('/:id', reads, async (req, res) => {
    const id = String(req.params.id)
    const { share, song } = validId(id) ? await findShare(db, id) : { share: null, song: null }
    const state = shareState(share, song)
    if (state !== 'open' || !share || !song) return sendClosed(res, state === 'open' ? 'missing' : state)
    const revision = await latestRevision(db, song)
    if (!revision) return sendError(res, 404, 'NOT_FOUND')
    const owner = await db.User.findByPk(share.userId, { attributes: ['displayName'] })
    await db.Share.increment('views', { where: { id: share.id } })
    const body: SharedSongResponse = {
      share: {
        id: share.id,
        title: song.title,
        artist: song.artist,
        trackCount: song.trackCount,
        revision: song.revision,
        sharedBy: owner?.displayName ?? '',
        updatedAt: new Date(song.updatedAt).toISOString(),
        expiresAt: share.expiresAt ? new Date(share.expiresAt).toISOString() : null,
        ...viewOptions(share),
      },
      data: Buffer.from(revision.data).toString('base64'),
    }
    res.json(body)
  })

  router.post('/:id/report', reports, express.json({ limit: '8kb' }), async (req, res) => {
    const { value, error } = reportSchema.validate(req.body)
    if (error) return sendError(res, 400, 'VALIDATION_INVALID')
    const id = String(req.params.id)
    const share = validId(id) ? await db.Share.findByPk(id) : null
    if (!share) return sendError(res, 404, 'NOT_FOUND')
    await db.ShareReport.create({
      shareId: share.id,
      reason: value.reason,
      message: value.message,
      contact: value.contact ?? '',
    })
    console.info(`[shares] report (${value.reason}) for /s/${share.id}`)
    res.status(201).end()
  })

  return router
}

/** `/s/:id`: the app's page with the song's link preview, and `/s/:id/preview`, the image. */
export function sharePageRoutes(db: Database, config: ServerConfig): Router {
  const router = Router()
  const readIndex = indexHtmlReader(config.staticDir)

  router.get('/:id/preview', async (req, res) => {
    const id = String(req.params.id)
    const { share, song } = validId(id) ? await findShare(db, id) : { share: null, song: null }
    res.set('X-Robots-Tag', 'noindex')
    if (shareState(share, song) !== 'open' || !share?.previewData) {
      // No image of its own: the site's (a crawler still gets a picture).
      return res.redirect(302, '/og-image.png')
    }
    res.set('Content-Type', share.previewType || 'image/png')
    // The URL names the version (`?v=`), so a changed image gets a new address.
    res.set('Cache-Control', 'public, max-age=86400')
    res.send(Buffer.from(share.previewData))
  })

  router.get('/:id', async (req, res) => {
    const id = String(req.params.id)
    const html = readIndex()
    if (!html) return sendError(res, 404, 'NOT_FOUND')
    const { share, song } = validId(id) ? await findShare(db, id) : { share: null, song: null }
    const state = shareState(share, song)
    const info = sharePageInfo(config, id, state, song, share)
    res.status(state === 'open' ? 200 : state === 'missing' ? 404 : 410)
    // The owner can turn the link off at any time: always ask again.
    res.set('Cache-Control', 'no-cache')
    res.set('X-Robots-Tag', 'noindex')
    res.type('html').send(renderSharePage(html, info))
  })

  return router
}
