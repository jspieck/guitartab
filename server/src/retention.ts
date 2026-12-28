import { Op } from 'sequelize'
import type { ServerConfig } from './config'
import type { Database } from './db'
import { deleteShares } from './shares'
import { dayOf } from './usage'

/**
 * Deletes error reports older than REPORT_RETENTION_DAYS (30) and feedback older than
 * FEEDBACK_RETENTION_DAYS (365), as the privacy page promises, plus expired logins, used e-mail
 * links, deleted songs' tombstones, long-expired share links, old handled reports and usage
 * totals older than 25 months. Runs on start and twice a day.
 */

const DAY_MS = 24 * 60 * 60 * 1000
/** Two years to compare, plus the running month. */
const USAGE_DAYS = 25 * 31
const INTERVAL_MS = 12 * 60 * 60 * 1000

export async function pruneOldRows(
  db: Database,
  config: Pick<ServerConfig, 'reportRetentionDays' | 'feedbackRetentionDays'> & {
    library?: Pick<ServerConfig['library'], 'tombstoneDays'>
  },
  now = Date.now(),
): Promise<{ reports: number; feedback: number; accounts: number }> {
  const reports = await db.ErrorReport.destroy({
    where: { createdAt: { [Op.lt]: new Date(now - config.reportRetentionDays * DAY_MS) } },
  })
  const feedback = await db.Feedback.destroy({
    where: { createdAt: { [Op.lt]: new Date(now - config.feedbackRetentionDays * DAY_MS) } },
  })
  await db.UsageCount.destroy({ where: { day: { [Op.lt]: dayOf(now - USAGE_DAYS * DAY_MS) } } })
  const accounts = await pruneAccountRows(db, config.library?.tombstoneDays ?? 30, now)
  return { reports, feedback, accounts }
}

/** Expired logins and e-mail links, and deleted songs' tombstones after `tombstoneDays` (Big win 48). */
async function pruneAccountRows(db: Database, tombstoneDays: number, now: number): Promise<number> {
  const sessions = await db.UserSession.destroy({ where: { expiresAt: { [Op.lt]: new Date(now) } } })
  const tokens = await db.EmailToken.destroy({ where: { expiresAt: { [Op.lt]: new Date(now - DAY_MS) } } })
  const old = new Date(now - tombstoneDays * DAY_MS)
  const deadSongs = await db.LibrarySong.findAll({
    where: { deletedAt: { [Op.lt]: old } },
    attributes: ['id'],
  })
  if (deadSongs.length) await deleteShares(db, { songId: deadSongs.map((song) => song.id) })
  const tombstones = await db.LibrarySong.destroy({ where: { deletedAt: { [Op.lt]: old } } })
  return sessions + tokens + tombstones + (await pruneShareRows(db, now))
}

/**
 * Big win 49: a link that expired more than 30 days ago is deleted (until then its page says
 * "expired"), and so are handled reports after a year. Taken-down links stay while their song
 * exists: they keep it from being shared again.
 */
async function pruneShareRows(db: Database, now: number): Promise<number> {
  const expired = await deleteShares(db, { expiresAt: { [Op.lt]: new Date(now - 30 * DAY_MS) } })
  const reports = await db.ShareReport.destroy({
    where: { resolvedAt: { [Op.lt]: new Date(now - 365 * DAY_MS) } },
  })
  return expired + reports
}

export function schedulePruning(db: Database, config: ServerConfig): NodeJS.Timeout {
  const run = () =>
    pruneOldRows(db, config).then(
      ({ reports, feedback, accounts }) => {
        if (reports || feedback || accounts)
          console.info(
            `[retention] deleted ${reports} old error reports, ${feedback} old feedback messages, ${accounts} expired logins/links/deleted songs`,
          )
      },
      (error) => console.error('[retention] pruning failed:', error),
    )
  void run()
  const timer = setInterval(run, INTERVAL_MS)
  timer.unref()
  return timer
}
