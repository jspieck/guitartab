import express, { Router, type Handler, type Response } from 'express'
import Joi from 'joi'
import { Op } from 'sequelize'
import {
  LIBRARY_LIMITS,
  type LibraryConflict,
  type LibraryListResponse,
  type LibrarySongCreatePayload,
  type LibrarySongPatchPayload,
  type LibrarySongResponse,
  type LibrarySongUpdatePayload,
} from '../../../src/types/backendApi'
import { currentUser, requireUser } from '../auth'
import type { ServerConfig } from '../config'
import type { Database, LibrarySong } from '../db'
import { rateLimit, sendError } from '../http'
import {
  addRevision,
  cleanTags,
  fallbackTitle,
  latestRevision,
  newSongId,
  readUpload,
  revisionView,
  songView,
  usageOf,
} from '../library'
import { deleteShares } from '../shares'

/**
 * `/api/songs`: the signed-in user's library. Every query is scoped to that user; another
 * user's song id answers 404 like a missing one.
 *
 * Sync (offline-first, the client keeps its own copy): `PUT` saves a new version only when the
 * client's `baseRevision` is still the newest, otherwise 409 with the server's metadata, and the
 * client keeps both copies. `GET /api/songs?since=` lists what changed, deleted songs included.
 */

// base64 is 4/3 of the bytes, plus JSON around it.
const BODY_LIMIT = `${Math.ceil((LIBRARY_LIMITS.songBytes * 4) / 3 / 1024) + 16}kb`

const folder = Joi.string().trim().allow('').max(LIBRARY_LIMITS.folder)
const tags = Joi.array().items(Joi.string().trim().min(1).max(LIBRARY_LIMITS.tag)).max(LIBRARY_LIMITS.tags)
const device = Joi.string().trim().allow('').max(LIBRARY_LIMITS.device).default('')
const data = Joi.string()
  .max(Math.ceil((LIBRARY_LIMITS.songBytes * 4) / 3) + 4)
  .required()

const createSchema = Joi.object<LibrarySongCreatePayload>({ data, folder: folder.default(''), tags, device })
const updateSchema = Joi.object<LibrarySongUpdatePayload>({
  data,
  baseRevision: Joi.number().integer().min(0).required(),
  device,
})
const patchSchema = Joi.object<LibrarySongPatchPayload>({ folder, tags }).min(1)
const listSchema = Joi.object({
  since: Joi.date().iso(),
  q: Joi.string().trim().allow('').max(200),
  folder: Joi.string().allow('').max(LIBRARY_LIMITS.folder),
})

async function ownSong(db: Database, res: Response, id: string): Promise<LibrarySong | null> {
  const song = await db.LibrarySong.findOne({ where: { id, userId: currentUser(res).id, deletedAt: null } })
  if (!song) sendError(res, 404, 'NOT_FOUND')
  return song
}

/** Whether `extraBytes` more (and `extraSongs` more songs) still fit the user's quota. */
async function fitsQuota(
  db: Database,
  config: ServerConfig,
  userId: string,
  extraSongs: number,
  extraBytes: number,
) {
  const usage = await usageOf(db, config, userId)
  return usage.songs + extraSongs <= usage.maxSongs && usage.bytes + extraBytes <= usage.maxBytes
}

function escapeLike(text: string): string {
  return text.replace(/[\\%_]/g, (char) => `\\${char}`)
}

function conflict(res: Response, song: LibrarySong): void {
  const body: LibraryConflict = { code: 'CONFLICT', song: songView(song) }
  res.status(409).json(body)
}

export function songRoutes(db: Database, config: ServerConfig): Router {
  const router = Router()
  const json = express.json({ limit: BODY_LIMIT })
  const writes = rateLimit({ windowMs: 60 * 1000, max: 60 * config.rateLimitScale })
  router.use(requireUser(db))
  listAndCreateRoutes(router, db, config, json, writes)
  songContentRoutes(router, db, config, json, writes)
  songMetaRoutes(router, db, json, writes)
  revisionRoutes(router, db, config, writes)
  return router
}

/** The list and new songs. */
function listAndCreateRoutes(
  router: Router,
  db: Database,
  config: ServerConfig,
  json: Handler,
  writes: Handler,
): void {
  router.get('/', async (req, res) => {
    const { value, error } = listSchema.validate(req.query)
    if (error) return sendError(res, 400, 'VALIDATION_INVALID')
    const userId = currentUser(res).id
    const where: Record<string | symbol, unknown> = { userId }
    // With `since` deleted songs are listed too (as tombstones), so a device can drop its copy.
    if (value.since) where.updatedAt = { [Op.gt]: value.since }
    else where.deletedAt = null
    if (value.folder !== undefined) where.folder = value.folder
    if (value.q) {
      const pattern = `%${escapeLike(value.q)}%`
      where[Op.or] = [
        { title: { [Op.like]: pattern } },
        { artist: { [Op.like]: pattern } },
        { tags: { [Op.like]: pattern } },
      ]
    }
    const songs = await db.LibrarySong.findAll({ where, order: [['updatedAt', 'DESC']] })
    const body: LibraryListResponse = {
      songs: songs.map(songView),
      usage: await usageOf(db, config, userId),
      serverTime: new Date().toISOString(),
    }
    res.json(body)
  })

  router.post('/', writes, json, async (req, res) => {
    const { value, error } = createSchema.validate(req.body)
    if (error) return sendError(res, 400, 'VALIDATION_INVALID')
    const upload = readUpload(value.data)
    if (!upload) return sendError(res, 400, 'SONG_INVALID')
    if (upload.bytes.length > LIBRARY_LIMITS.songBytes) return sendError(res, 413, 'PAYLOAD_TOO_LARGE')
    const userId = currentUser(res).id
    if (!(await fitsQuota(db, config, userId, 1, upload.bytes.length)))
      return sendError(res, 413, 'QUOTA_EXCEEDED')
    const song = await db.sequelize.transaction(async (transaction) => {
      const created = await db.LibrarySong.create(
        {
          id: newSongId(),
          userId,
          title: fallbackTitle(upload.summary),
          artist: upload.summary.artist,
          trackCount: upload.summary.trackCount,
          folder: value.folder ?? '',
          tags: cleanTags(value.tags),
          revision: 1,
          sizeBytes: upload.bytes.length,
          deletedAt: null,
        },
        { transaction },
      )
      await addRevision(db, config, created, 1, upload.bytes, value.device ?? '', transaction)
      return created
    })
    res.status(201).json({ song: songView(song) })
  })
}

/** One song: read it, its metadata, save a new version. */
function songContentRoutes(
  router: Router,
  db: Database,
  config: ServerConfig,
  json: Handler,
  writes: Handler,
): void {
  router.get('/:id', async (req, res) => {
    const song = await ownSong(db, res, String(req.params.id))
    if (!song) return
    const revision = await latestRevision(db, song)
    if (!revision) return sendError(res, 404, 'NOT_FOUND')
    const body: LibrarySongResponse = {
      song: songView(song),
      data: Buffer.from(revision.data).toString('base64'),
    }
    res.json(body)
  })

  router.get('/:id/meta', async (req, res) => {
    const song = await db.LibrarySong.findOne({
      where: { id: String(req.params.id), userId: currentUser(res).id },
    })
    if (!song) return sendError(res, 404, 'NOT_FOUND')
    res.json({ song: songView(song) })
  })

  router.put('/:id', writes, json, async (req, res) => {
    const { value, error } = updateSchema.validate(req.body)
    if (error) return sendError(res, 400, 'VALIDATION_INVALID')
    const song = await ownSong(db, res, String(req.params.id))
    if (!song) return
    if (value.baseRevision !== song.revision) return conflict(res, song)
    const upload = readUpload(value.data)
    if (!upload) return sendError(res, 400, 'SONG_INVALID')
    if (upload.bytes.length > LIBRARY_LIMITS.songBytes) return sendError(res, 413, 'PAYLOAD_TOO_LARGE')
    if (!(await fitsQuota(db, config, song.userId, 0, upload.bytes.length - song.sizeBytes)))
      return sendError(res, 413, 'QUOTA_EXCEEDED')
    const next = song.revision + 1
    const saved = await db.sequelize.transaction(async (transaction) => {
      // Only if nobody saved in between (two devices at the same moment): the row is the lock.
      const [updated] = await db.LibrarySong.update(
        {
          revision: next,
          title: fallbackTitle(upload.summary),
          artist: upload.summary.artist,
          trackCount: upload.summary.trackCount,
          sizeBytes: upload.bytes.length,
        },
        { where: { id: song.id, revision: song.revision }, transaction },
      )
      if (updated !== 1) return false
      await addRevision(db, config, song, next, upload.bytes, value.device ?? '', transaction)
      return true
    })
    await song.reload()
    if (!saved) return conflict(res, song)
    res.json({ song: songView(song) })
  })
}

/** Folder, tags, delete. */
function songMetaRoutes(router: Router, db: Database, json: Handler, writes: Handler): void {
  router.patch('/:id', writes, json, async (req, res) => {
    const { value, error } = patchSchema.validate(req.body)
    if (error) return sendError(res, 400, 'VALIDATION_INVALID')
    const song = await ownSong(db, res, String(req.params.id))
    if (!song) return
    const changes: Partial<LibrarySong> = {}
    if (value.folder !== undefined) changes.folder = value.folder
    if (value.tags !== undefined) changes.tags = cleanTags(value.tags)
    // `changed('updatedAt')` so a sync with `since` sees the change even if nothing else differs.
    song.set(changes)
    song.changed('updatedAt', true)
    await song.save()
    res.json({ song: songView(song) })
  })

  router.delete('/:id', writes, async (req, res) => {
    const song = await ownSong(db, res, String(req.params.id))
    if (!song) return
    await db.sequelize.transaction(async (transaction) => {
      await db.LibraryRevision.destroy({ where: { songId: song.id }, transaction })
      // Its share links stop working at once (Big win 49).
      await deleteShares(db, { songId: song.id }, transaction)
      // A tombstone: no content, no size; listed by `since` until the retention job removes it.
      await song.update({ deletedAt: new Date(), sizeBytes: 0 }, { transaction })
    })
    res.status(204).end()
  })
}

/** Saved versions: list, read, restore. */
function revisionRoutes(router: Router, db: Database, config: ServerConfig, writes: Handler): void {
  router.get('/:id/revisions', async (req, res) => {
    const song = await ownSong(db, res, String(req.params.id))
    if (!song) return
    const revisions = await db.LibraryRevision.findAll({
      where: { songId: song.id },
      attributes: ['revision', 'sizeBytes', 'device', 'createdAt'],
      order: [['revision', 'DESC']],
    })
    res.json({ revisions: revisions.map(revisionView) })
  })

  router.get('/:id/revisions/:revision', async (req, res) => {
    const song = await ownSong(db, res, String(req.params.id))
    if (!song) return
    const number = Number.parseInt(String(req.params.revision), 10)
    const revision = Number.isFinite(number)
      ? await db.LibraryRevision.findOne({ where: { songId: song.id, revision: number } })
      : null
    if (!revision) return sendError(res, 404, 'NOT_FOUND')
    const body: LibrarySongResponse = {
      song: { ...songView(song), revision: revision.revision, sizeBytes: revision.sizeBytes },
      data: Buffer.from(revision.data).toString('base64'),
    }
    res.json(body)
  })

  /** Makes an old version the newest again (as a new version, so nothing is lost). */
  router.post('/:id/revisions/:revision/restore', writes, async (req, res) => {
    const song = await ownSong(db, res, String(req.params.id))
    if (!song) return
    const number = Number.parseInt(String(req.params.revision), 10)
    const old = Number.isFinite(number)
      ? await db.LibraryRevision.findOne({ where: { songId: song.id, revision: number } })
      : null
    if (!old) return sendError(res, 404, 'NOT_FOUND')
    const upload = readUpload(Buffer.from(old.data).toString('base64'))
    if (!upload) return sendError(res, 400, 'SONG_INVALID')
    const next = song.revision + 1
    await db.sequelize.transaction(async (transaction) => {
      await song.update(
        {
          revision: next,
          title: fallbackTitle(upload.summary),
          artist: upload.summary.artist,
          trackCount: upload.summary.trackCount,
          sizeBytes: upload.bytes.length,
        },
        { transaction },
      )
      await addRevision(db, config, song, next, upload.bytes, `Restored version ${number}`, transaction)
    })
    res.json({ song: songView(song) })
  })
}
