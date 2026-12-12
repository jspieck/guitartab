import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import type { ServerConfig } from './config'

/**
 * `node app.js backup`: dumps the MySQL database to `backups/serenetab-<date>-<time>.sql.gz`
 * with mysqldump and keeps the newest BACKUP_KEEP (default 14). mysqldump must be on PATH; on
 * netcup Plesk use the Backup-Manager instead (OPERATIONS.md). Adapted from Logivilia.
 */

function timestamp(): string {
  return new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 13)
}

function prune(dir: string, keep: number): void {
  const dumps = fs
    .readdirSync(dir)
    .filter((file) => /^serenetab-.*\.sql\.gz$/.test(file))
    .sort()
    .reverse()
  for (const old of dumps.slice(keep)) {
    fs.unlinkSync(path.join(dir, old))
    console.info(`Removed old backup ${old}`)
  }
}

export function backupDatabase(
  config: ServerConfig,
  env: Record<string, string | undefined> = process.env,
): Promise<string> {
  if (config.db.dialect !== 'mysql')
    return Promise.reject(new Error('Backups are for MySQL only (DB_DIALECT is sqlite).'))
  const dir = path.resolve(env.BACKUP_DIR || 'backups')
  const keep = Number.parseInt(env.BACKUP_KEEP ?? '', 10) || 14
  fs.mkdirSync(dir, { recursive: true })
  const target = path.join(dir, `serenetab-${timestamp()}.sql.gz`)
  const args = [
    '--single-transaction',
    '--no-tablespaces',
    '-h',
    config.db.host,
    '-P',
    String(config.db.port),
    '-u',
    config.db.user,
    config.db.name,
  ]
  return new Promise((resolve, reject) => {
    // The password goes through the environment, so it doesn't show in the process list.
    const dump = spawn('mysqldump', args, {
      env: { ...process.env, MYSQL_PWD: config.db.password },
      stdio: ['ignore', 'pipe', 'inherit'],
    })
    const out = fs.createWriteStream(target)
    dump.stdout.pipe(zlib.createGzip()).pipe(out)
    const fail = (message: string) => {
      fs.rmSync(target, { force: true })
      reject(new Error(message))
    }
    dump.on('error', (error) => fail(`Cannot run mysqldump: ${error.message}`))
    dump.on('close', (code) => {
      if (code !== 0) return fail(`mysqldump exited with code ${code}; no backup written.`)
      out.on('close', () => {
        prune(dir, keep)
        resolve(target)
      })
    })
  })
}
