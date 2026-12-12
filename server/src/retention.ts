import { Op } from 'sequelize'
import type { ServerConfig } from './config'
import type { Database } from './db'

/**
 * Deletes error reports older than REPORT_RETENTION_DAYS (30) and feedback older than
 * FEEDBACK_RETENTION_DAYS (365), as the privacy page promises. Runs on start and twice a day.
 */

const DAY_MS = 24 * 60 * 60 * 1000
const INTERVAL_MS = 12 * 60 * 60 * 1000

export async function pruneOldRows(
  db: Database,
  config: Pick<ServerConfig, 'reportRetentionDays' | 'feedbackRetentionDays'>,
  now = Date.now(),
): Promise<{ reports: number; feedback: number }> {
  const reports = await db.ErrorReport.destroy({
    where: { createdAt: { [Op.lt]: new Date(now - config.reportRetentionDays * DAY_MS) } },
  })
  const feedback = await db.Feedback.destroy({
    where: { createdAt: { [Op.lt]: new Date(now - config.feedbackRetentionDays * DAY_MS) } },
  })
  return { reports, feedback }
}

export function schedulePruning(db: Database, config: ServerConfig): NodeJS.Timeout {
  const run = () =>
    pruneOldRows(db, config).then(
      ({ reports, feedback }) => {
        if (reports || feedback)
          console.info(`[retention] deleted ${reports} old error reports, ${feedback} old feedback messages`)
      },
      (error) => console.error('[retention] pruning failed:', error),
    )
  void run()
  const timer = setInterval(run, INTERVAL_MS)
  timer.unref()
  return timer
}
