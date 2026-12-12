import path from 'node:path'
import dotenv from 'dotenv'

/**
 * Configuration comes from environment variables only. On Plesk they are set under
 * Node.js → "Umgebungsvariablen"; for local development a git-ignored `server/.env`
 * (see `.env.example`) is read. Nothing secret has a default.
 */

export type DbDialect = 'mysql' | 'sqlite'

export interface ServerConfig {
  env: 'production' | 'development' | 'test'
  port: number
  db: {
    dialect: DbDialect
    host: string
    port: number
    name: string
    user: string
    password: string
    /** SQLite only: a file path or `:memory:`. */
    storage: string
  }
  /** Apply pending migrations on start (default); `false` refuses to start while any are pending. */
  migrateOnStart: boolean
  /** Days an error report is kept. */
  reportRetentionDays: number
  /** Days a feedback message is kept. */
  feedbackRetentionDays: number
  /** At most this many error reports per day in total; more are dropped (a flood or a loop). */
  reportsPerDayMax: number
  /** Secret for the `/api/admin/*` endpoints (at least 32 characters); empty turns them off. */
  adminToken: string
  /** Built frontend to serve for paths that aren't `/api` (empty: none). */
  staticDir: string
  /** How many proxies sit in front of the app (Plesk: nginx → Passenger = 1). */
  trustProxy: number
}

type Env = Record<string, string | undefined>

let dotenvLoaded = false

/** Reads `.env` once (development only; never overrides variables that are already set). */
export function loadDotenv(env: Env = process.env): void {
  if (dotenvLoaded || env.NODE_ENV === 'production' || env.NODE_ENV === 'test') return
  dotenvLoaded = true
  dotenv.config({ quiet: true } as dotenv.DotenvConfigOptions)
}

function intOf(value: string | undefined, fallback: number): number {
  const parsed = Number.parseInt(value ?? '', 10)
  return Number.isFinite(parsed) ? parsed : fallback
}

function envName(value: string | undefined): ServerConfig['env'] {
  if (value === 'production' || value === 'test') return value
  return 'development'
}

/** The default static folder in production: `dist/` next to the start file's folder (the deploy layout). */
function defaultStaticDir(env: ServerConfig['env'], given: string | undefined): string {
  if (given !== undefined) return given === 'off' ? '' : path.resolve(given)
  return env === 'production' ? path.resolve('dist') : ''
}

/**
 * DB_DIALECT if given. Otherwise tests use SQLite, and so does a development start without
 * DB_USER (a file `local.sqlite` in the working folder): `npm run dev -w server` just works.
 */
function dialectOf(name: ServerConfig['env'], env: Env): DbDialect {
  if (env.DB_DIALECT === 'sqlite' || env.DB_DIALECT === 'mysql') return env.DB_DIALECT
  if (name === 'test' || (name === 'development' && !env.DB_USER)) return 'sqlite'
  return 'mysql'
}

export function readConfig(env: Env = process.env): ServerConfig {
  const name = envName(env.NODE_ENV)
  const dialect = dialectOf(name, env)
  const adminToken = env.ADMIN_TOKEN ?? ''
  return {
    env: name,
    port: intOf(env.PORT, 3000),
    db: {
      dialect,
      host: env.DB_HOST ?? 'localhost',
      port: intOf(env.DB_PORT, 3306),
      name: env.DB_NAME ?? 'serenetab',
      user: env.DB_USER ?? '',
      password: env.DB_PASSWORD ?? '',
      storage: env.DB_STORAGE ?? (name === 'test' ? ':memory:' : 'local.sqlite'),
    },
    migrateOnStart: env.DB_MIGRATE_ON_START !== 'false',
    reportRetentionDays: intOf(env.REPORT_RETENTION_DAYS, 30),
    feedbackRetentionDays: intOf(env.FEEDBACK_RETENTION_DAYS, 365),
    reportsPerDayMax: intOf(env.REPORTS_PER_DAY_MAX, 5000),
    adminToken: adminToken.length >= 32 ? adminToken : '',
    staticDir: defaultStaticDir(name, env.STATIC_DIR),
    trustProxy: intOf(env.TRUST_PROXY, 1),
  }
}

/** Problems that must stop a production start (logged, then the process exits). */
export function configProblems(config: ServerConfig, env: Env = process.env): string[] {
  const problems: string[] = []
  if (config.env !== 'production') return problems
  if (config.db.dialect === 'mysql' && !config.db.user) problems.push('DB_USER is not set')
  if (env.ADMIN_TOKEN && !config.adminToken) problems.push('ADMIN_TOKEN is shorter than 32 characters')
  return problems
}
