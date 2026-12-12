import { Router, type Request, type Response } from 'express'
import { fn, col, literal, Op } from 'sequelize'
import type { ServerConfig } from '../config'
import type { Database } from '../db'
import { rateLimit, requireAdmin } from '../http'
import { tailLog } from '../logger'

/**
 * Read-only views for the site owner until accounts exist (Big win 48), behind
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

  return router
}
