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
  /** The site's public address, for links in e-mails (`https://example.org`, no trailing slash). */
  publicUrl: string
  /** Multiplies the per-IP limits of sign-in and library requests (tests sign in many times from one IP). */
  rateLimitScale: number
  /** Session cookie only over HTTPS (production). */
  cookieSecure: boolean
  /** Days a login stays valid without signing in again. */
  sessionDays: number
  mail: MailConfig
  library: {
    maxSongs: number
    maxBytes: number
    /** Versions kept per song (the latest included). */
    revisionsKept: number
    /** Days a deleted song stays as a tombstone, so other devices learn it was deleted. */
    tombstoneDays: number
  }
}

export interface MailConfig {
  /** SMTP host; empty = no mail server. In development the links are then written to the log. */
  host: string
  port: number
  secure: boolean
  user: string
  password: string
  from: string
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
    publicUrl: (env.PUBLIC_URL ?? 'http://127.0.0.1:4179').replace(/\/+$/, ''),
    rateLimitScale: Math.max(1, intOf(env.RATE_LIMIT_SCALE, 1)),
    cookieSecure: env.COOKIE_SECURE ? env.COOKIE_SECURE === 'true' : name === 'production',
    sessionDays: intOf(env.SESSION_DAYS, 60),
    mail: mailConfig(env),
    library: libraryConfig(env),
  }
}

/** SMTP (netcup's mail server on the host, as Logivilia); port 465 means implicit TLS. */
function mailConfig(env: Env): MailConfig {
  const port = intOf(env.SMTP_PORT, 465)
  return {
    host: env.SMTP_HOST ?? '',
    port,
    secure: env.SMTP_SECURE ? env.SMTP_SECURE === 'true' : port === 465,
    user: env.SMTP_USER ?? '',
    password: env.SMTP_PASSWORD ?? '',
    from: env.MAIL_FROM ?? env.SMTP_USER ?? '',
  }
}

function libraryConfig(env: Env): ServerConfig['library'] {
  return {
    maxSongs: intOf(env.LIBRARY_MAX_SONGS, 500),
    maxBytes: intOf(env.LIBRARY_MAX_MB, 50) * 1024 * 1024,
    revisionsKept: Math.max(1, intOf(env.LIBRARY_REVISIONS_KEPT, 20)),
    tombstoneDays: intOf(env.LIBRARY_TOMBSTONE_DAYS, 30),
  }
}

/** Problems that must stop a production start (logged, then the process exits). */
export function configProblems(config: ServerConfig, env: Env = process.env): string[] {
  const problems: string[] = []
  if (config.env !== 'production') return problems
  if (config.db.dialect === 'mysql' && !config.db.user) problems.push('DB_USER is not set')
  if (env.ADMIN_TOKEN && !config.adminToken) problems.push('ADMIN_TOKEN is shorter than 32 characters')
  // E-mail links (sign-in, password reset) point at PUBLIC_URL.
  if (config.mail.host && !env.PUBLIC_URL) problems.push('SMTP_HOST is set but PUBLIC_URL is not')
  if (env.PUBLIC_URL && !config.publicUrl.startsWith('https://'))
    problems.push('PUBLIC_URL must start with https://')
  return problems
}
