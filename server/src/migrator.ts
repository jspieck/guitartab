import { SequelizeStorage, Umzug } from 'umzug'
import type { QueryInterface, Sequelize } from 'sequelize'
import * as reportsAndFeedback from './migrations/20261206-01-reports-and-feedback'
import * as accountsAndLibrary from './migrations/20261213-01-accounts-and-library'
import * as shares from './migrations/20261213-02-shares'
import * as usageCounts from './migrations/20261228-01-usage-counts'

/**
 * Schema changes, in order. The list is explicit (no file glob) so the esbuild bundle contains
 * them. Add a new file to `migrations/` named `<date>-<nn>-<what>.ts` and append it here; never
 * edit one that has run on the host. Applied names are recorded in the `SequelizeMeta` table.
 *
 * The server applies pending ones on start (`app.ts`) unless `DB_MIGRATE_ON_START=false`;
 * then it refuses to start while any are pending, and `node app.js migrate` applies them.
 */

interface Migration {
  up(queryInterface: QueryInterface): Promise<void>
  down(queryInterface: QueryInterface): Promise<void>
}

const MIGRATIONS: [string, Migration][] = [
  ['20261206-01-reports-and-feedback', reportsAndFeedback],
  ['20261213-01-accounts-and-library', accountsAndLibrary],
  ['20261213-02-shares', shares],
  ['20261228-01-usage-counts', usageCounts],
]

type Logger = Pick<Console, 'info' | 'warn' | 'error' | 'debug'> | undefined

export function createMigrator(sequelize: Sequelize, logger: Logger = undefined) {
  const context = sequelize.getQueryInterface()
  return new Umzug({
    migrations: MIGRATIONS.map(([name, migration]) => ({
      name,
      up: () => migration.up(context),
      down: () => migration.down(context),
    })),
    context,
    storage: new SequelizeStorage({ sequelize }),
    logger,
  })
}

/** Applies every pending migration; returns the names applied. */
export async function runMigrations(sequelize: Sequelize): Promise<string[]> {
  return (await createMigrator(sequelize).up()).map((migration) => migration.name)
}

export async function pendingMigrations(sequelize: Sequelize): Promise<string[]> {
  return (await createMigrator(sequelize).pending()).map((migration) => migration.name)
}

export async function migrationStatus(
  sequelize: Sequelize,
): Promise<{ applied: string[]; pending: string[] }> {
  const migrator = createMigrator(sequelize)
  return {
    applied: (await migrator.executed()).map((migration) => migration.name),
    pending: (await migrator.pending()).map((migration) => migration.name),
  }
}
