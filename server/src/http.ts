import crypto from 'node:crypto'
import type { NextFunction, Request, Response } from 'express'
import type { ApiError, ApiErrorCode } from '../../src/types/backendApi'

/**
 * Small HTTP helpers: error answers (`{ code }` only; the app has its own text for each code),
 * an in-memory rate limiter and the admin token check.
 */

export function sendError(res: Response, status: number, code: ApiErrorCode): void {
  const body: ApiError = { code }
  res.status(status).json(body)
}

export interface RateLimitOptions {
  windowMs: number
  max: number
  now?: () => number
}

/**
 * Fixed-window limiter keyed by client IP (`req.ip`, from X-Forwarded-For behind the host's
 * proxy: `trust proxy`). Good enough for one process; the IPs live only in memory.
 */
export function rateLimit({ windowMs, max, now = Date.now }: RateLimitOptions) {
  const hits = new Map<string, { count: number; resetAt: number }>()
  const cleanup = setInterval(() => {
    const time = now()
    for (const [key, entry] of hits) if (entry.resetAt <= time) hits.delete(key)
  }, windowMs)
  cleanup.unref()

  return (req: Request, res: Response, next: NextFunction): void => {
    const key = req.ip ?? 'unknown'
    const time = now()
    let entry = hits.get(key)
    if (!entry || entry.resetAt <= time) {
      entry = { count: 0, resetAt: time + windowMs }
      hits.set(key, entry)
    }
    entry.count += 1
    if (entry.count > max) {
      res.set('Retry-After', String(Math.ceil((entry.resetAt - time) / 1000)))
      sendError(res, 429, 'RATE_LIMITED')
      return
    }
    next()
  }
}

/** Compares in constant time, so the token can't be guessed character by character. */
function sameSecret(given: string, expected: string): boolean {
  const a = crypto.createHash('sha256').update(given).digest()
  const b = crypto.createHash('sha256').update(expected).digest()
  return crypto.timingSafeEqual(a, b)
}

/** `Authorization: Bearer <ADMIN_TOKEN>`; without a configured token the admin API doesn't exist. */
export function requireAdmin(adminToken: string) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!adminToken) return sendError(res, 404, 'NOT_FOUND')
    const header = req.get('authorization') ?? ''
    const given = header.startsWith('Bearer ') ? header.slice(7) : ''
    if (!given || !sameSecret(given, adminToken)) return sendError(res, 401, 'UNAUTHORIZED')
    next()
  }
}

/** Rejects a promise after `ms`. */
export function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined
  return Promise.race([
    promise,
    new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => reject(new Error('timeout')), ms)
    }),
  ]).finally(() => clearTimeout(timer))
}
