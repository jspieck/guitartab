import crypto from 'node:crypto'
import { promisify } from 'node:util'
import type { NextFunction, Request, Response } from 'express'
import { Op } from 'sequelize'
import { CSRF_HEADER, CSRF_VALUE, type AccountUser } from '../../src/types/backendApi'
import type { ServerConfig } from './config'
import type { Database, User, UserSession } from './db'
import { sendError } from './http'

/**
 * Accounts (Big win 48): password hashing, the login session cookie, the CSRF guard.
 *
 * A login is a random 32-byte token in the httpOnly cookie `st_session` (decision 3 of the
 * audit: safer against XSS than a token in sessionStorage); the database keeps only its
 * SHA-256, so a leaked backup signs nobody in. The cookie is SameSite=Lax and every request
 * that changes something must carry `X-Requested-With: SereneTab`, which a cross-site form or
 * fetch can't send without CORS (the server allows none).
 */

export const SESSION_COOKIE = 'st_session'
const SEEN_EVERY_MS = 5 * 60 * 1000

const scrypt = promisify(crypto.scrypt) as (
  password: string,
  salt: Buffer,
  keylen: number,
  options: crypto.ScryptOptions,
) => Promise<Buffer>

// N = 2^15: ~50 ms per hash here; memory 32 MB (maxmem must allow 128 * N * r).
const SCRYPT = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16)
  const hash = await scrypt(password, salt, 32, SCRYPT)
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt.toString('base64')}$${hash.toString('base64')}`
}

export async function verifyPassword(password: string, stored: string | null): Promise<boolean> {
  const parts = (stored ?? '').split('$')
  if (parts.length !== 6 || parts[0] !== 'scrypt') {
    // Same work as a real check, so the answer time doesn't tell whether the account exists.
    await scrypt(password, Buffer.alloc(16), 32, SCRYPT)
    return false
  }
  const [, n, r, p, salt, hash] = parts
  const expected = Buffer.from(hash, 'base64')
  const actual = await scrypt(password, Buffer.from(salt, 'base64'), expected.length, {
    N: Number(n),
    r: Number(r),
    p: Number(p),
    maxmem: SCRYPT.maxmem,
  })
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected)
}

export function randomToken(): string {
  return crypto.randomBytes(32).toString('base64url')
}

export function sha256(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex')
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase()
}

const BROWSERS: [RegExp, string][] = [
  [/Edg(e|A|iOS)?\//, 'Edge'],
  [/OPR\/|Opera/, 'Opera'],
  [/SamsungBrowser\//, 'Samsung Internet'],
  [/Firefox\/|FxiOS\//, 'Firefox'],
  [/Chrome\/|CriOS\//, 'Chrome'],
  [/Safari\//, 'Safari'],
]
const SYSTEMS: [RegExp, string][] = [
  [/iPad/, 'iPadOS'],
  [/iPhone|iPod/, 'iOS'],
  [/Android/, 'Android'],
  [/Windows/, 'Windows'],
  [/CrOS/, 'ChromeOS'],
  [/Mac OS X|Macintosh/, 'macOS'],
  [/Linux/, 'Linux'],
]

/** Browser, system and device class from a User-Agent (as Logivilia's sessions list). */
export function describeAgent(userAgent: string | undefined): {
  browser: string
  os: string
  device: string
} {
  const ua = (userAgent ?? '').slice(0, 500)
  const first = (list: [RegExp, string][]) => list.find(([pattern]) => pattern.test(ua))?.[1] ?? ''
  let device = 'desktop'
  if (/iPad|Tablet/.test(ua) || (/Android/.test(ua) && !/Mobile/.test(ua))) device = 'tablet'
  else if (/Mobi|iPhone|iPod/.test(ua)) device = 'phone'
  return { browser: first(BROWSERS), os: first(SYSTEMS), device }
}

export function cookieValue(req: Request, name: string): string {
  const header = req.get('cookie') ?? ''
  for (const part of header.split(';')) {
    const index = part.indexOf('=')
    if (index > 0 && part.slice(0, index).trim() === name) {
      try {
        return decodeURIComponent(part.slice(index + 1).trim())
      } catch {
        return ''
      }
    }
  }
  return ''
}

function setSessionCookie(res: Response, config: ServerConfig, token: string, maxAgeMs: number): void {
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: config.cookieSecure,
    sameSite: 'lax',
    path: '/api',
    maxAge: maxAgeMs,
  })
}

export function clearSessionCookie(res: Response, config: ServerConfig): void {
  res.clearCookie(SESSION_COOKIE, {
    httpOnly: true,
    secure: config.cookieSecure,
    sameSite: 'lax',
    path: '/api',
  })
}

/** Signs `user` in on this device: a new session row and the cookie. */
export async function startSession(
  db: Database,
  config: ServerConfig,
  user: User,
  req: Request,
  res: Response,
): Promise<void> {
  const now = new Date()
  await db.UserSession.destroy({ where: { userId: user.id, expiresAt: { [Op.lt]: now } } })
  const token = randomToken()
  const maxAgeMs = config.sessionDays * 24 * 60 * 60 * 1000
  await db.UserSession.create({
    id: sha256(token),
    publicId: crypto.randomUUID(),
    userId: user.id,
    ...describeAgent(req.get('user-agent')),
    lastSeenAt: now,
    expiresAt: new Date(now.getTime() + maxAgeMs),
  })
  await user.update({ lastLoginAt: now })
  setSessionCookie(res, config, token, maxAgeMs)
}

export function accountView(user: User): AccountUser {
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    hasPassword: Boolean(user.passwordHash),
    createdAt: new Date(user.createdAt).toISOString(),
  }
}

export interface AuthedLocals {
  user: User
  session: UserSession
}

/** The session behind the request's cookie, or null (missing, unknown or expired). */
export async function sessionOf(db: Database, req: Request): Promise<AuthedLocals | null> {
  const token = cookieValue(req, SESSION_COOKIE)
  if (!token || token.length > 100) return null
  const session = await db.UserSession.findOne({
    where: { id: sha256(token), expiresAt: { [Op.gt]: new Date() } },
  })
  if (!session) return null
  const user = await db.User.findByPk(session.userId)
  if (!user) return null
  if (Date.now() - new Date(session.lastSeenAt).getTime() > SEEN_EVERY_MS) {
    session.update({ lastSeenAt: new Date() }).catch((error) => {
      console.error('[auth] session update failed:', (error as Error).message)
    })
  }
  return { user, session }
}

/** 401 without a valid session; otherwise `res.locals.user` and `res.locals.session`. */
export function requireUser(db: Database) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const found = await sessionOf(db, req)
    if (!found) return sendError(res, 401, 'UNAUTHORIZED')
    res.locals.user = found.user
    res.locals.session = found.session
    next()
  }
}

export function currentUser(res: Response): User {
  return res.locals.user as User
}

export function currentSession(res: Response): UserSession {
  return res.locals.session as UserSession
}

/** Rejects requests that change something unless they carry the app's custom header. */
export function csrfGuard(req: Request, res: Response, next: NextFunction): void {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return next()
  if (req.get(CSRF_HEADER) !== CSRF_VALUE) return sendError(res, 403, 'CSRF')
  next()
}
