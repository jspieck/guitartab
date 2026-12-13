import express, { Router, type Handler } from 'express'
import { zipSync } from 'fflate'
import Joi from 'joi'
import { Op } from 'sequelize'
import {
  LIBRARY_LIMITS,
  type AccountDeletePayload,
  type AccountSession,
  type AccountUpdatePayload,
} from '../../../src/types/backendApi'
import {
  accountView,
  clearSessionCookie,
  currentSession,
  currentUser,
  hashPassword,
  requireUser,
  verifyPassword,
} from '../auth'
import type { ServerConfig } from '../config'
import type { Database, User } from '../db'
import { rateLimit, sendError } from '../http'
import { safeFileName, songView, usageOf } from '../library'
import { deleteShares, shareView } from '../shares'
import { SERVER_VERSION } from '../version'

/**
 * `/api/account`: the account page's endpoints. Profile and password, the signed-in devices,
 * "download all my data" (a zip of every song as .gt plus a JSON of everything stored about
 * the user) and deleting the account with everything in it.
 */

const updateSchema = Joi.object<AccountUpdatePayload>({
  displayName: Joi.string().trim().allow('').max(LIBRARY_LIMITS.displayName),
  currentPassword: Joi.string().max(LIBRARY_LIMITS.passwordMax),
  newPassword: Joi.string().min(LIBRARY_LIMITS.passwordMin).max(LIBRARY_LIMITS.passwordMax),
}).min(1)
const deleteSchema = Joi.object<AccountDeletePayload>({
  email: Joi.string().trim().lowercase().max(254).required(),
})

export function accountRoutes(db: Database, config: ServerConfig): Router {
  const router = Router()
  const json = express.json({ limit: '4kb' })
  const sensitive = rateLimit({ windowMs: 15 * 60 * 1000, max: 10 * config.rateLimitScale })
  router.use(requireUser(db))
  profileRoutes(router, db, config, json, sensitive)
  sessionRoutes(router, db)
  dataRoutes(router, db, config, json, sensitive)
  return router
}

/** Profile and password. */
function profileRoutes(
  router: Router,
  db: Database,
  config: ServerConfig,
  json: Handler,
  sensitive: Handler,
): void {
  router.get('/', async (_req, res) => {
    const user = currentUser(res)
    res.json({ user: accountView(user), usage: await usageOf(db, config, user.id) })
  })

  router.patch('/', sensitive, json, async (req, res) => {
    const { value, error } = updateSchema.validate(req.body)
    if (error) return sendError(res, 400, 'VALIDATION_INVALID')
    const user = currentUser(res)
    const changes: { displayName?: string; passwordHash?: string } = {}
    if (value.displayName !== undefined) changes.displayName = value.displayName
    if (value.newPassword) {
      // Setting a first password needs no old one (the session proves who it is); changing one does.
      if (user.passwordHash && !(await verifyPassword(value.currentPassword ?? '', user.passwordHash)))
        return sendError(res, 401, 'INVALID_CREDENTIALS')
      changes.passwordHash = await hashPassword(value.newPassword)
    }
    await user.update(changes)
    if (changes.passwordHash) {
      // Other devices signed in with the old password are signed out.
      await db.UserSession.destroy({ where: { userId: user.id, id: { [Op.ne]: currentSession(res).id } } })
    }
    res.json({ user: accountView(user) })
  })
}

/** Signed-in devices. */
function sessionRoutes(router: Router, db: Database): void {
  router.get('/sessions', async (_req, res) => {
    const current = currentSession(res)
    const sessions = await db.UserSession.findAll({
      where: { userId: currentUser(res).id, expiresAt: { [Op.gt]: new Date() } },
      order: [['lastSeenAt', 'DESC']],
    })
    const body: AccountSession[] = sessions.map((session) => ({
      id: session.publicId,
      browser: session.browser,
      os: session.os,
      device: session.device,
      createdAt: new Date(session.createdAt).toISOString(),
      lastSeenAt: new Date(session.lastSeenAt).toISOString(),
      current: session.id === current.id,
    }))
    res.json({ sessions: body })
  })

  router.delete('/sessions/:id', async (req, res) => {
    const removed = await db.UserSession.destroy({
      where: { userId: currentUser(res).id, publicId: String(req.params.id) },
    })
    if (!removed) return sendError(res, 404, 'NOT_FOUND')
    res.status(204).end()
  })

  /** Signs out every device but this one. */
  router.post('/sessions/revoke-others', async (_req, res) => {
    await db.UserSession.destroy({
      where: { userId: currentUser(res).id, id: { [Op.ne]: currentSession(res).id } },
    })
    res.status(204).end()
  })
}

/** The zip of "download all my data": every song's newest version as .gt, plus account.json. */
async function exportFiles(db: Database, user: User): Promise<Record<string, Uint8Array>> {
  const songs = await db.LibrarySong.findAll({
    where: { userId: user.id, deletedAt: null },
    order: [['title', 'ASC']],
  })
  const files: Record<string, Uint8Array> = {}
  const used = new Set<string>()
  for (const song of songs) {
    const revision = await db.LibraryRevision.findOne({ where: { songId: song.id, revision: song.revision } })
    if (!revision) continue
    const base = `songs/${song.folder ? `${safeFileName(song.folder)}/` : ''}${safeFileName(song.title)}`
    let name = `${base}.gt`
    for (let n = 2; used.has(name.toLowerCase()); n++) name = `${base} (${n}).gt`
    used.add(name.toLowerCase())
    files[name] = new Uint8Array(revision.data)
  }
  const sessions = await db.UserSession.findAll({ where: { userId: user.id } })
  const shares = await db.Share.findAll({
    where: { userId: user.id },
    attributes: { exclude: ['previewData'] },
  })
  const summary = {
    exportedAt: new Date().toISOString(),
    server: SERVER_VERSION,
    account: { ...accountView(user), lastLoginAt: user.lastLoginAt },
    songs: songs.map(songView),
    shares: shares.map(shareView),
    devices: sessions.map((session) => ({
      browser: session.browser,
      os: session.os,
      device: session.device,
      createdAt: session.createdAt,
      lastSeenAt: session.lastSeenAt,
    })),
  }
  files['account.json'] = new TextEncoder().encode(JSON.stringify(summary, null, 2))
  return files
}

/** Download all data, delete the account. */
function dataRoutes(
  router: Router,
  db: Database,
  config: ServerConfig,
  json: Handler,
  sensitive: Handler,
): void {
  router.get('/export', sensitive, async (_req, res) => {
    // .gt files are compressed already.
    const zip = zipSync(await exportFiles(db, currentUser(res)), { level: 0 })
    res.set('Content-Type', 'application/zip')
    res.set('Content-Disposition', 'attachment; filename="serenetab-my-data.zip"')
    res.send(Buffer.from(zip))
  })

  router.delete('/', sensitive, json, async (req, res) => {
    const { value, error } = deleteSchema.validate(req.body)
    if (error) return sendError(res, 400, 'VALIDATION_INVALID')
    const user = currentUser(res)
    if (value.email !== user.email) return sendError(res, 400, 'VALIDATION_INVALID')
    const songIds = (await db.LibrarySong.findAll({ where: { userId: user.id }, attributes: ['id'] })).map(
      (song) => song.id,
    )
    await db.sequelize.transaction(async (transaction) => {
      await deleteShares(db, { userId: user.id }, transaction)
      if (songIds.length) await db.LibraryRevision.destroy({ where: { songId: songIds }, transaction })
      await db.LibrarySong.destroy({ where: { userId: user.id }, transaction })
      await db.UserSession.destroy({ where: { userId: user.id }, transaction })
      await db.EmailToken.destroy({ where: { email: user.email }, transaction })
      await user.destroy({ transaction })
    })
    console.info(`[auth] account ${user.id} deleted with its ${songIds.length} songs`)
    clearSessionCookie(res, config)
    res.status(204).end()
  })
}
