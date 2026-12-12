import fs from 'node:fs'
import path from 'node:path'
import util from 'node:util'

/**
 * File logging for hosts where the Node console is not visible (netcup Plesk shows only the
 * web server's logs). `install()` copies everything written via console.log/info/warn/error
 * into LOG_FILE with a timestamp, and records crashes (uncaught exceptions, unhandled promise
 * rejections) before the process dies. `GET /api/admin/logs` returns the tail.
 *
 * LOG_FILE defaults to `logs/app.log` under the working directory (Passenger starts the app in
 * the app root, outside the document root `dist/`, so it can't be downloaded). The file is
 * rotated to `app.log.1` once it passes LOG_MAX_BYTES (default 5 MB): at most two files.
 * Adapted from Logivilia's backend/utils/logger.js.
 */

const DEFAULT_MAX_BYTES = 5 * 1024 * 1024

let logFile: string | null = null
let maxBytes = DEFAULT_MAX_BYTES
let installed = false
let writing = false // guards against recursion if a write itself logs

function rotateIfNeeded(file: string): void {
  try {
    if (fs.statSync(file).size >= maxBytes) fs.renameSync(file, `${file}.1`)
  } catch {
    // ENOENT: no file yet, nothing to rotate.
  }
}

function writeLine(level: string, args: unknown[]): void {
  if (!logFile || writing) return
  writing = true
  try {
    rotateIfNeeded(logFile)
    const text = util.format(...args)
    fs.appendFileSync(logFile, `${new Date().toISOString()} ${level.toUpperCase().padEnd(5)} ${text}\n`)
  } catch {
    // Logging must never take the app down; the console still has the line.
  } finally {
    writing = false
  }
}

export function installLogger(
  env: Record<string, string | undefined> = process.env,
  { handleCrashes = true }: { handleCrashes?: boolean } = {},
): void {
  if (installed || env.NODE_ENV === 'test' || env.LOG_FILE === 'off') return
  installed = true
  const file = path.resolve(env.LOG_FILE || path.join('logs', 'app.log'))
  maxBytes = Number.parseInt(env.LOG_MAX_BYTES ?? '', 10) || DEFAULT_MAX_BYTES
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true })
  } catch (error) {
    console.error(`[logger] cannot create the log folder for ${file}:`, (error as Error).message)
    return
  }
  logFile = file

  for (const level of ['log', 'info', 'warn', 'error'] as const) {
    const original = console[level].bind(console)
    console[level] = (...args: unknown[]) => {
      original(...args)
      writeLine(level === 'log' ? 'info' : level, args)
    }
  }

  if (!handleCrashes) return
  process.on('uncaughtException', (error) => {
    console.error('Uncaught exception (process exits):', error)
    process.exit(1)
  })
  process.on('unhandledRejection', (reason) => {
    console.error('Unhandled promise rejection:', reason)
  })
}

/** For one access line per failed request (the web server's log already has every request). */
export function logRequestLine(line: string): void {
  writeLine('http', [line])
}

/** The last `lines` lines of the current log file ('' if there is none). */
export function tailLog(lines: number): string {
  if (!logFile) return ''
  try {
    // At most the last 1 MB: plenty for a few hundred lines.
    const { size } = fs.statSync(logFile)
    const start = Math.max(0, size - 1024 * 1024)
    const fd = fs.openSync(logFile, 'r')
    try {
      const buffer = Buffer.alloc(size - start)
      fs.readSync(fd, buffer, 0, buffer.length, start)
      return buffer.toString('utf8').split('\n').filter(Boolean).slice(-lines).join('\n')
    } finally {
      fs.closeSync(fd)
    }
  } catch {
    return ''
  }
}

export function currentLogFile(): string | null {
  return logFile
}
