import crypto from 'node:crypto'
import express, { Router, type Request, type Response } from 'express'
import Joi from 'joi'
import { Op } from 'sequelize'
import {
  FEEDBACK_LIMITS,
  REPORT_LIMITS,
  type ErrorReportPayload,
  type FeedbackPayload,
  type HealthResponse,
  USAGE_EVENTS,
  type UsagePayload,
} from '../../../src/types/backendApi'
import type { ServerConfig } from '../config'
import type { Database } from '../db'
import { rateLimit, sendError, withTimeout } from '../http'
import { countUsage } from '../usage'
import { SERVER_VERSION } from '../version'

/** The endpoints anyone may call: health, error reports, feedback, usage counts. */

const DB_TIMEOUT_MS = 3000
const DAY_MS = 24 * 60 * 60 * 1000

const reportSchema = Joi.object<ErrorReportPayload>({
  message: Joi.string().trim().min(1).max(REPORT_LIMITS.message).required(),
  stack: Joi.string().allow('').max(REPORT_LIMITS.stack).default(''),
  source: Joi.string().valid('vue', 'window', 'promise', 'other').default('other'),
  appVersion: Joi.string().trim().min(1).max(REPORT_LIMITS.appVersion).required(),
  layout: Joi.string().allow('').max(REPORT_LIMITS.layout).default(''),
})

const feedbackSchema = Joi.object<FeedbackPayload>({
  message: Joi.string().trim().min(1).max(FEEDBACK_LIMITS.message).required(),
  contact: Joi.string().trim().allow('').max(FEEDBACK_LIMITS.contact).default(''),
  mood: Joi.string().valid('happy', 'neutral', 'unhappy', '').default(''),
  appVersion: Joi.string().trim().min(1).max(FEEDBACK_LIMITS.appVersion).required(),
})

const usageSchema = Joi.object<UsagePayload>({
  events: Joi.array()
    .items(Joi.string().valid(...USAGE_EVENTS))
    .min(1)
    .max(USAGE_EVENTS.length)
    .required(),
})

/**
 * Same error → same fingerprint across users and deploys: the message plus the first two stack
 * frames without line/column numbers and without the hash in chunk names.
 */
export function reportFingerprint(message: string, stack: string): string {
  const frames = stack
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line && line !== message && !line.startsWith(`Error: ${message}`))
    .slice(0, 2)
    .map((line) => line.replace(/:\d+:\d+\)?$/, '').replace(/-[A-Za-z0-9_-]{8}\.js/g, '.js'))
  return crypto
    .createHash('sha1')
    .update([message, ...frames].join('\n'))
    .digest('hex')
}

function healthHandler(db: Database) {
  return async (_req: Request, res: Response) => {
    let ok = true
    try {
      await withTimeout(db.sequelize.query('SELECT 1'), DB_TIMEOUT_MS)
    } catch (error) {
      ok = false
      console.error('[health] database check failed:', (error as Error).message)
    }
    const body: HealthResponse = {
      status: ok ? 'ok' : 'error',
      db: ok ? 'ok' : 'error',
      uptime: Math.round(process.uptime()),
      version: SERVER_VERSION,
      time: new Date().toISOString(),
    }
    res.set('Cache-Control', 'no-store')
    res.status(ok ? 200 : 503).json(body)
  }
}

function reportHandler(db: Database, config: ServerConfig) {
  return async (req: Request, res: Response) => {
    const { value, error } = reportSchema.validate(req.body, { stripUnknown: false })
    if (error) return sendError(res, 400, 'VALIDATION_INVALID')
    // A loop on many machines must not fill the database.
    const today = await db.ErrorReport.count({
      where: { createdAt: { [Op.gt]: new Date(Date.now() - DAY_MS) } },
    })
    if (today >= config.reportsPerDayMax) return sendError(res, 429, 'RATE_LIMITED')
    const stack = value.stack ?? ''
    await db.ErrorReport.create({
      message: value.message,
      stack,
      source: value.source ?? 'other',
      appVersion: value.appVersion,
      layout: value.layout ?? '',
      userAgent: (req.get('user-agent') ?? '').slice(0, 300),
      fingerprint: reportFingerprint(value.message, stack),
    })
    res.status(204).end()
  }
}

function feedbackHandler(db: Database) {
  return async (req: Request, res: Response) => {
    const { value, error } = feedbackSchema.validate(req.body)
    if (error) return sendError(res, 400, 'VALIDATION_INVALID')
    await db.Feedback.create({
      message: value.message,
      contact: value.contact ?? '',
      mood: value.mood ?? '',
      appVersion: value.appVersion,
    })
    console.info(`[feedback] new message (${value.message.length} characters, mood ${value.mood || '-'})`)
    res.status(204).end()
  }
}

/** Big win 36: adds to today's totals; nothing about the request itself is stored. */
function usageHandler(db: Database) {
  return async (req: Request, res: Response) => {
    const { value, error } = usageSchema.validate(req.body)
    if (error) return sendError(res, 400, 'VALIDATION_INVALID')
    await countUsage(db, value.events)
    res.status(204).end()
  }
}

export function publicRoutes(db: Database, config: ServerConfig): Router {
  const router = Router()
  router.get('/health', healthHandler(db))
  router.post(
    '/reports',
    rateLimit({ windowMs: 10 * 60 * 1000, max: 20 }),
    express.json({ limit: '16kb' }),
    reportHandler(db, config),
  )
  router.post(
    '/feedback',
    rateLimit({ windowMs: 60 * 60 * 1000, max: 5 }),
    express.json({ limit: '16kb' }),
    feedbackHandler(db),
  )
  router.post(
    '/usage',
    rateLimit({ windowMs: 10 * 60 * 1000, max: 60 }),
    express.json({ limit: '2kb' }),
    usageHandler(db),
  )
  return router
}
