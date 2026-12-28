import { literal, Op, UniqueConstraintError } from 'sequelize'
import type { UsageEvent } from '../../src/types/backendApi'
import type { Database } from './db'

/**
 * Usage numbers (Big win 36): how often the app was started and which features were used, as
 * daily totals. No row belongs to a person: no address, browser, id or time of day is stored,
 * so the totals can't tell whether two starts were the same visitor.
 */

export function dayOf(time: number): string {
  return new Date(time).toISOString().slice(0, 10)
}

/** Adds one to today's total of `name`. */
async function addOne(db: Database, day: string, name: string): Promise<void> {
  const increment = async () => {
    const [changed] = await db.UsageCount.update({ count: literal('count + 1') }, { where: { day, name } })
    return changed > 0
  }
  if (await increment()) return
  try {
    await db.UsageCount.create({ day, name, count: 1 })
  } catch (error) {
    // two first events of the day at once: the other request made the row
    if (!(error instanceof UniqueConstraintError)) throw error
    await increment()
  }
}

/** Counts each event of a request once. */
export async function countUsage(db: Database, events: UsageEvent[], now = Date.now()): Promise<void> {
  const day = dayOf(now)
  for (const name of new Set(events)) await addOne(db, day, name)
}

export interface UsageMonth {
  /** YYYY-MM */
  month: string
  counts: Record<string, number>
}

/** Totals per month, newest first, over the last `months` months (this one included). */
export async function usageByMonth(db: Database, months: number, now = Date.now()): Promise<UsageMonth[]> {
  const first = new Date(now)
  first.setUTCDate(1)
  first.setUTCMonth(first.getUTCMonth() - (months - 1))
  const rows = await db.UsageCount.findAll({
    where: { day: { [Op.gte]: dayOf(first.getTime()) } },
    raw: true,
  })
  const byMonth = new Map<string, Record<string, number>>()
  for (const { day, name, count } of rows) {
    const month = day.slice(0, 7)
    const counts = byMonth.get(month) ?? {}
    counts[name] = (counts[name] ?? 0) + Number(count)
    byMonth.set(month, counts)
  }
  return [...byMonth].sort(([a], [b]) => b.localeCompare(a)).map(([month, counts]) => ({ month, counts }))
}
