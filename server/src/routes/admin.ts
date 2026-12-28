import express, { Router, type Request, type Response } from 'express'
import Joi from 'joi'
import { fn, col, literal, Op } from 'sequelize'
import type { ServerConfig } from '../config'
import type { Database } from '../db'
import { rateLimit, requireAdmin } from '../http'
import { tailLog } from '../logger'
import { SHARE_ID_PATTERN, SHARE_LIMITS } from '../../../src/types/backendApi'
import { shareView } from '../shares'
import { usageByMonth } from '../usage'

/**
 * Views for the site owner (logs, error reports, feedback, reported share links), behind
 * `Authorization: Bearer <ADMIN_TOKEN>`; without ADMIN_TOKEN they answer 404. OPERATIONS.md
 * shows how to call them from the browser console.
 */

const DAY_MS = 24 * 60 * 60 * 1000

function daysOf(req: Request, fallback: number): number {
  const days = Number.parseInt(String(req.query.days ?? ''), 10)
  return Number.isFinite(days) && days > 0 ? Math.min(days, 400) : fallback
}

export function adminRoutes(db: Database, config: ServerConfig): Router {
  const router = Router()
  // Against guessing the token: few tries per IP.
  router.use(rateLimit({ windowMs: 15 * 60 * 1000, max: 60 }), requireAdmin(config.adminToken))

  router.get('/logs', (req: Request, res: Response) => {
    const lines = Math.min(Number.parseInt(String(req.query.lines ?? ''), 10) || 200, 2000)
    res.set('Cache-Control', 'no-store')
    res.type('text/plain').send(tailLog(lines))
  })

  /** Error reports of the last `days` (default 7), grouped by fingerprint, most frequent first. */
  router.get('/reports', async (req: Request, res: Response) => {
    const since = new Date(Date.now() - daysOf(req, 7) * DAY_MS)
    const groups = await db.ErrorReport.findAll({
      attributes: [
        'fingerprint',
        [fn('COUNT', col('id')), 'count'],
        [fn('MAX', col('createdAt')), 'lastSeen'],
        [fn('MAX', col('id')), 'latestId'],
      ],
      where: { createdAt: { [Op.gt]: since } },
      group: ['fingerprint'],
      order: [[literal('count'), 'DESC']],
      limit: 100,
      raw: true,
    })
    const latestIds = groups.map((group) => (group as unknown as { latestId: number }).latestId)
    const latest = await db.ErrorReport.findAll({ where: { id: latestIds }, raw: true })
    const byId = new Map(latest.map((report) => [report.id, report]))
    res.set('Cache-Control', 'no-store')
    res.json(
      groups.map((group) => {
        const { count, lastSeen, latestId } = group as unknown as {
          count: number
          lastSeen: string
          latestId: number
        }
        return { count: Number(count), lastSeen, example: byId.get(latestId) }
      }),
    )
  })

  router.get('/feedback', async (req: Request, res: Response) => {
    const since = new Date(Date.now() - daysOf(req, 30) * DAY_MS)
    const rows = await db.Feedback.findAll({
      where: { createdAt: { [Op.gt]: since } },
      order: [['createdAt', 'DESC']],
      limit: 500,
      raw: true,
    })
    res.set('Cache-Control', 'no-store')
    res.json(rows)
  })

  /** Starts and feature use per month (Big win 36), newest first; `?months=` (default 12). */
  router.get('/usage', async (req: Request, res: Response) => {
    const months = Number.parseInt(String(req.query.months ?? ''), 10)
    res.set('Cache-Control', 'no-store')
    res.json(await usageByMonth(db, months > 0 ? Math.min(months, 25) : 12))
  })

  shareAdminRoutes(router, db, config)
  return router
}

const takedownSchema = Joi.object({
  reason: Joi.string().trim().allow('').max(SHARE_LIMITS.takedownReason).default(''),
})

/**
 * Big win 49, audit decision 4 (notice and takedown): reports about share links, and taking a
 * link down (it stops opening, its song can't be shared again) or restoring it. The admin page
 * `admin.html` calls these.
 */
function shareAdminRoutes(router: Router, db: Database, config: ServerConfig): void {
  const json = express.json({ limit: '4kb' })

  async function shareDetails(id: string) {
    const share = await db.Share.findByPk(id, { attributes: { exclude: ['previewData'] } })
    if (!share) return null
    const [song, owner, reports] = await Promise.all([
      db.LibrarySong.findByPk(share.songId, { attributes: ['title', 'artist', 'deletedAt'] }),
      db.User.findByPk(share.userId, { attributes: ['id', 'email', 'displayName'] }),
      db.ShareReport.findAll({ where: { shareId: id }, order: [['createdAt', 'DESC']], raw: true }),
    ])
    return {
      share: { ...shareView(share), takedownReason: share.takedownReason },
      url: `${config.publicUrl}/s/${share.id}`,
      song: song ? { title: song.title, artist: song.artist, deleted: Boolean(song.deletedAt) } : null,
      owner: owner ? { id: owner.id, email: owner.email, displayName: owner.displayName } : null,
      reports,
    }
  }

  /** Links with reports; open ones first (`?all=1` also lists handled ones). */
  router.get('/shares/reports', async (req: Request, res: Response) => {
    const where = req.query.all ? {} : { resolvedAt: null }
    const rows = await db.ShareReport.findAll({
      attributes: ['shareId', [fn('MAX', col('createdAt')), 'lastReport']],
      where,
      group: ['shareId'],
      order: [[literal('lastReport'), 'DESC']],
      limit: 200,
      raw: true,
    })
    const details = await Promise.all(rows.map((row) => shareDetails(row.shareId)))
    res.json(details.filter(Boolean))
  })

  router.get('/shares/:id', async (req: Request, res: Response) => {
    const details = await shareDetails(idOf(req))
    if (!details) return res.status(404).json({ code: 'NOT_FOUND' })
    res.json(details)
  })

  router.post('/shares/:id/takedown', json, async (req: Request, res: Response) => {
    const { value, error } = takedownSchema.validate(req.body ?? {})
    if (error) return res.status(400).json({ code: 'VALIDATION_INVALID' })
    const share = await db.Share.findByPk(idOf(req))
    if (!share) return res.status(404).json({ code: 'NOT_FOUND' })
    await share.update({ takenDownAt: share.takenDownAt ?? new Date(), takedownReason: value.reason })
    await resolveReports(share.id, 'taken-down')
    console.info(`[shares] /s/${share.id} taken down${value.reason ? `: ${value.reason}` : ''}`)
    res.json(await shareDetails(share.id))
  })

  router.post('/shares/:id/restore', async (req: Request, res: Response) => {
    const share = await db.Share.findByPk(idOf(req))
    if (!share) return res.status(404).json({ code: 'NOT_FOUND' })
    await share.update({ takenDownAt: null, takedownReason: '' })
    await resolveReports(share.id, 'restored')
    console.info(`[shares] /s/${share.id} restored`)
    res.json(await shareDetails(share.id))
  })

  /** The reports were looked at and the link stays. */
  router.post('/shares/:id/dismiss', async (req: Request, res: Response) => {
    const share = await db.Share.findByPk(idOf(req))
    if (!share) return res.status(404).json({ code: 'NOT_FOUND' })
    await resolveReports(share.id, 'dismissed')
    res.json(await shareDetails(share.id))
  })

  function idOf(req: Request): string {
    const id = String(req.params.id)
    return SHARE_ID_PATTERN.test(id) ? id : ''
  }

  async function resolveReports(shareId: string, resolution: string): Promise<void> {
    await db.ShareReport.update(
      { resolvedAt: new Date(), resolution },
      { where: { shareId, resolvedAt: null } },
    )
  }
}
