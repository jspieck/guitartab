import fs from 'node:fs'
import path from 'node:path'
import express, { type NextFunction, type Request, type Response } from 'express'
import helmet from 'helmet'
import type { ServerConfig } from './config'
import type { Database } from './db'
import { sendError } from './http'
import { logRequestLine } from './logger'
import { csrfGuard } from './auth'
import { accountRoutes } from './routes/account'
import { adminRoutes } from './routes/admin'
import { authRoutes } from './routes/auth'
import { publicRoutes } from './routes/public'
import { publicShareRoutes, sharePageRoutes, shareRoutes } from './routes/shares'
import { songRoutes } from './routes/songs'

/**
 * Builds the Express app without listening, so tests use it directly (supertest); `app.ts`
 * adds the database check, migrations and `listen()`.
 *
 * On the host the web server serves the built app from the document root (`dist/`) itself,
 * with the headers of its `.htaccess`, and passes everything else (`/api/…`) to this process.
 * The page's Content-Security-Policy therefore stays in `.htaccess` (one source); the API only
 * answers JSON and gets a locked-down policy of its own.
 */

function staticFiles(dir: string) {
  return express.static(dir, {
    index: 'index.html',
    setHeaders(res, file) {
      // Hashed build files never change; pages, version.json, the service worker and the app
      // manifest must be fresh (as in .htaccess).
      if (file.includes(`${path.sep}assets${path.sep}`))
        res.set('Cache-Control', 'public, max-age=31536000, immutable')
      else if (/\.(html|json|webmanifest)$/.test(file) || file.endsWith(`${path.sep}sw.js`))
        res.set('Cache-Control', 'no-cache')
    },
  })
}

function errorStatus(error: unknown): number {
  const given =
    (error as { status?: number; statusCode?: number }).status ??
    (error as { statusCode?: number }).statusCode
  return typeof given === 'number' && given >= 400 && given < 600 ? given : 500
}

export function createApp(db: Database, config: ServerConfig): express.Express {
  const app = express()
  // Behind the host's proxy req.ip must come from X-Forwarded-For, or the rate limiter sees
  // every client as one.
  app.set('trust proxy', config.trustProxy)
  app.disable('x-powered-by')
  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false,
      // Same as .htaccess: one year, not for subdomains (staging may differ).
      strictTransportSecurity: { maxAge: 31_536_000, includeSubDomains: false },
    }),
  )

  if (config.env !== 'test') {
    // Failed requests go to the log file; the web server's access log has the rest.
    app.use((req, res, next) => {
      const started = Date.now()
      res.on('finish', () => {
        if (res.statusCode >= 500)
          logRequestLine(`${req.method} ${req.originalUrl} ${res.statusCode} ${Date.now() - started} ms`)
      })
      next()
    })
  }

  app.use('/api', (_req, res, next) => {
    res.set('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'")
    res.set('Cache-Control', 'no-store')
    next()
  })
  app.use('/api', publicRoutes(db, config))
  app.use('/api/admin', adminRoutes(db, config))
  // Big win 48: accounts and the library (session cookie; CSRF guard on every change).
  app.use('/api/auth', csrfGuard, authRoutes(db, config))
  app.use('/api/account', csrfGuard, accountRoutes(db, config))
  app.use('/api/songs', csrfGuard, songRoutes(db, config))
  // Big win 49: share links. Reading and reporting need no account (and no CSRF header: they
  // use no session).
  app.use('/api/shares', csrfGuard, shareRoutes(db, config))
  app.use('/api/public/shares', publicShareRoutes(db, config))
  app.use('/api', (_req, res) => sendError(res, 404, 'NOT_FOUND'))

  // The share page is index.html with the song's link preview; the web server passes `/s/…` on
  // because no such file exists in the document root.
  app.use('/s', sharePageRoutes(db, config))

  if (config.staticDir && fs.existsSync(path.join(config.staticDir, 'index.html'))) {
    app.use(staticFiles(config.staticDir))
  }

  // Last resort for errors: log them with the request and answer without details.
  app.use((error: unknown, req: Request, res: Response, _next: NextFunction) => {
    const status = errorStatus(error)
    if (status >= 500) console.error(`Unhandled error in ${req.method} ${req.originalUrl}:`, error)
    if (res.headersSent) {
      req.socket.destroy()
      return
    }
    if (status === 413) return sendError(res, 413, 'PAYLOAD_TOO_LARGE')
    sendError(res, status, status < 500 ? 'VALIDATION_INVALID' : 'INTERNAL_ERROR')
  })

  return app
}
