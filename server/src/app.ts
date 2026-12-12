import { backupDatabase } from './backup'
import { configProblems, loadDotenv, readConfig } from './config'
import { createApp } from './createApp'
import { openDatabase } from './db'
import { installLogger } from './logger'
import { migrationStatus, pendingMigrations, runMigrations } from './migrator'
import { schedulePruning } from './retention'
import { SERVER_VERSION } from './version'

/**
 * Entry point and Plesk/Passenger start file (bundled to `dist/app.js`; on the host it is
 * `app.js` in the app root). Without arguments it starts the server; with one it runs a task:
 *
 *   node app.js                  start (applies pending migrations first)
 *   node app.js migrate          apply pending migrations and exit
 *   node app.js migrate:status   list applied and pending migrations
 *   node app.js backup           mysqldump into backups/ (OPERATIONS.md)
 */

const COMMANDS = ['migrate', 'migrate:status', 'backup'] as const
type Command = (typeof COMMANDS)[number]

// Passenger starts the file through its own loader, so only a known word counts as a command.
const command = COMMANDS.find((name) => name === process.argv[2]) as Command | undefined

loadDotenv()
// First, so everything below (startup errors included) lands in logs/app.log.
if (!command) installLogger()

const config = readConfig()

async function migrateOrRefuse(db: ReturnType<typeof openDatabase>): Promise<void> {
  if (!config.migrateOnStart) {
    const pending = await pendingMigrations(db.sequelize)
    if (pending.length > 0) {
      throw new Error(`Pending database migrations: ${pending.join(', ')}. Run "node app.js migrate" first.`)
    }
    return
  }
  const applied = await runMigrations(db.sequelize)
  if (applied.length > 0)
    console.info(`Applied ${applied.length} database migration(s): ${applied.join(', ')}`)
}

async function start(): Promise<void> {
  const problems = configProblems(config)
  if (problems.length > 0) throw new Error(`Configuration: ${problems.join('; ')}`)
  const db = openDatabase(config)
  await db.sequelize.authenticate()
  console.info(`SereneTab server ${SERVER_VERSION} (${config.env}), database ${config.db.dialect} connected`)
  await migrateOrRefuse(db)
  schedulePruning(db, config)
  const app = createApp(db, config)
  await new Promise<void>((resolve, reject) => {
    app
      .listen(config.port, () => {
        console.info(
          `Listening on port ${config.port}${config.staticDir ? `, serving ${config.staticDir}` : ''}`,
        )
        resolve()
      })
      .on('error', reject)
  })
}

async function runCommand(name: Command): Promise<void> {
  if (name === 'backup') {
    console.info(`Backup written: ${await backupDatabase(config)}`)
    return
  }
  const db = openDatabase(config)
  try {
    if (name === 'migrate') {
      const applied = await runMigrations(db.sequelize)
      console.info(applied.length > 0 ? `Applied ${applied.length} migration(s).` : 'Database is up to date.')
    } else {
      const { applied, pending } = await migrationStatus(db.sequelize)
      for (const migration of applied) console.info(`  applied  ${migration}`)
      for (const migration of pending) console.info(`  pending  ${migration}`)
    }
  } finally {
    await db.sequelize.close()
  }
}

if (command) {
  runCommand(command).catch((error) => {
    console.error(`${command} failed:`, error)
    process.exit(1)
  })
} else {
  start().catch((error) => {
    console.error('Unable to start the server:', error)
    process.exit(1)
  })
}
