import { Op } from 'sequelize'
import type { ServerConfig } from './config'
import type { Database } from './db'

/**
 * Deletes error reports older than REPORT_RETENTION_DAYS (30) and feedback older than
 * FEEDBACK_RETENTION_DAYS (365), as the privacy page promises, plus expired logins, used e-mail
 * links and deleted songs' tombstones. Runs on start and twice a day.
 */

const DAY_MS = 24 * 60 * 60 * 1000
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
  const accounts = await pruneAccountRows(db, config.library?.tombstoneDays ?? 30, now)
  return { reports, feedback, accounts }
}

/** Expired logins and e-mail links, and deleted songs' tombstones after `tombstoneDays` (Big win 48). */
async function pruneAccountRows(db: Database, tombstoneDays: number, now: number): Promise<number> {
  const sessions = await db.UserSession.destroy({ where: { expiresAt: { [Op.lt]: new Date(now) } } })
  const tokens = await db.EmailToken.destroy({ where: { expiresAt: { [Op.lt]: new Date(now - DAY_MS) } } })
  const tombstones = await db.LibrarySong.destroy({
    where: { deletedAt: { [Op.lt]: new Date(now - tombstoneDays * DAY_MS) } },
  })
  return sessions + tokens + tombstones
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
