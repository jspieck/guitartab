import crypto from 'node:crypto'
import express, { Router, type Handler, type Request, type Response } from 'express'
import Joi from 'joi'
import { Op } from 'sequelize'
import {
  LIBRARY_LIMITS,
  type AuthOptions,
  type EmailLinkPayload,
  type LoginPayload,
  type PasswordResetConfirmPayload,
  type SignupPayload,
  type TokenPayload,
} from '../../../src/types/backendApi'
import {
  accountView,
  clearSessionCookie,
  cookieValue,
  hashPassword,
  normalizeEmail,
  randomToken,
  SESSION_COOKIE,
  sessionOf,
  sha256,
  startSession,
  verifyPassword,
} from '../auth'
import type { ServerConfig } from '../config'
import type { Database, EmailTokenPurpose, User } from '../db'
import { rateLimit, sendError } from '../http'
import { canSendMail, sendMail } from '../mailer'

/**
 * Sign-up, sign-in (password or e-mail link, decision 2: both, the link as the default),
 * password reset, sign-out. Answers never reveal whether an address has an account, except
 * sign-up with a password ("EMAIL_TAKEN"), which every sign-up form gives away anyway.
 */

const MINUTE_MS = 60 * 1000
const LINK_VALID_MS = 20 * MINUTE_MS
const RESET_VALID_MS = 60 * MINUTE_MS

const email = Joi.string().trim().lowercase().email({ tlds: false }).max(LIBRARY_LIMITS.email)
const password = Joi.string().min(LIBRARY_LIMITS.passwordMin).max(LIBRARY_LIMITS.passwordMax)
const token = Joi.string().trim().min(20).max(100).required()

const signupSchema = Joi.object<SignupPayload>({
  email: email.required(),
  password: password.required(),
  displayName: Joi.string().trim().allow('').max(LIBRARY_LIMITS.displayName).default(''),
})
const loginSchema = Joi.object<LoginPayload>({
  email: email.required(),
  password: Joi.string().min(1).max(LIBRARY_LIMITS.passwordMax).required(),
})
const emailSchema = Joi.object<EmailLinkPayload>({ email: email.required() })
const tokenSchema = Joi.object<TokenPayload>({ token })
const resetSchema = Joi.object<PasswordResetConfirmPayload>({ token, password: password.required() })

/** At most `max` mails per address per window, whatever IP asks (no mail-bombing one person). */
function perAddressLimit(max: number, windowMs: number) {
  const hits = new Map<string, { count: number; resetAt: number }>()
  return (address: string): boolean => {
    const now = Date.now()
    for (const [key, entry] of hits) if (entry.resetAt <= now) hits.delete(key)
    const entry = hits.get(address) ?? { count: 0, resetAt: now + windowMs }
    entry.count += 1
    hits.set(address, entry)
    return entry.count <= max
  }
}

async function createEmailToken(db: Database, address: string, purpose: EmailTokenPurpose, validMs: number) {
  const value = randomToken()
  // An older unused link of the same kind stops working: only the newest mail counts.
  await db.EmailToken.destroy({ where: { email: address, purpose, usedAt: null } })
  await db.EmailToken.create({
    id: sha256(value),
    email: address,
    purpose,
    expiresAt: new Date(Date.now() + validMs),
    usedAt: null,
  })
  return value
}

/** Marks a token used and returns its address, or null (unknown, used, expired, wrong kind). */
async function consumeEmailToken(
  db: Database,
  value: string,
  purpose: EmailTokenPurpose,
): Promise<string | null> {
  const row = await db.EmailToken.findOne({
    where: { id: sha256(value), purpose, usedAt: null, expiresAt: { [Op.gt]: new Date() } },
  })
  if (!row) return null
  // Only one request can use it, even two at the same moment.
  const [updated] = await db.EmailToken.update(
    { usedAt: new Date() },
    { where: { id: row.id, usedAt: null } },
  )
  return updated === 1 ? row.email : null
}

function accountPageLink(config: ServerConfig, param: string, value: string): string {
  return `${config.publicUrl}/account.html?${param}=${encodeURIComponent(value)}`
}

function signInMail(config: ServerConfig, to: string, link: string, isNew: boolean) {
  sendMail(config, {
    to,
    subject: isNew ? 'Welcome to SereneTab – confirm your e-mail' : 'Your SereneTab sign-in link',
    text: [
      isNew ? 'Hello and welcome to SereneTab!' : 'Hello,',
      '',
      isNew
        ? 'Open this link to create your account and sign in:'
        : 'Open this link to sign in to SereneTab:',
      link,
      '',
      'The link works once and for 20 minutes.',
      "If you didn't ask for it, ignore this e-mail: nothing happens without the link.",
    ].join('\n'),
  })
}

function resetMail(config: ServerConfig, to: string, link: string) {
  sendMail(config, {
    to,
    subject: 'Reset your SereneTab password',
    text: [
      'Hello,',
      '',
      'Open this link to choose a new password:',
      link,
      '',
      'The link works once and for one hour. Choosing a new password signs you out on every device.',
      "If you didn't ask for it, ignore this e-mail: your password stays as it is.",
    ].join('\n'),
  })
}

async function createUser(db: Database, address: string, fields: Partial<User> = {}): Promise<User> {
  return db.User.create({
    id: crypto.randomUUID(),
    email: address,
    passwordHash: null,
    emailVerifiedAt: null,
    lastLoginAt: null,
    ...fields,
  } as User)
}

interface AuthLimits {
  json: Handler
  signInLimit: Handler
  mailLimit: Handler
  mailsPerAddress: (address: string) => boolean
}

export function authRoutes(db: Database, config: ServerConfig): Router {
  const router = Router()
  const limits: AuthLimits = {
    json: express.json({ limit: '4kb' }),
    signInLimit: rateLimit({ windowMs: 15 * MINUTE_MS, max: 20 * config.rateLimitScale }),
    mailLimit: rateLimit({ windowMs: 15 * MINUTE_MS, max: 5 * config.rateLimitScale }),
    mailsPerAddress: perAddressLimit(3, 15 * MINUTE_MS),
  }
  passwordRoutes(router, db, config, limits)
  emailRoutes(router, db, config, limits)
  return router
}

/** Options, the signed-in user, sign-up and sign-in with a password. */
function passwordRoutes(router: Router, db: Database, config: ServerConfig, limits: AuthLimits): void {
  const { json, signInLimit } = limits
  router.get('/options', (_req, res) => {
    const options: AuthOptions = { emailLinks: canSendMail(config) }
    res.json(options)
  })

  router.get('/me', async (req, res) => {
    const found = await sessionOf(db, req)
    if (!found) return sendError(res, 401, 'UNAUTHORIZED')
    res.json({ user: accountView(found.user) })
  })

  router.post('/signup', signInLimit, json, async (req, res) => {
    const { value, error } = signupSchema.validate(req.body)
    if (error) return sendError(res, 400, 'VALIDATION_INVALID')
    const existing = await db.User.findOne({ where: { email: value.email } })
    if (existing) return sendError(res, 409, 'EMAIL_TAKEN')
    const user = await createUser(db, value.email, {
      passwordHash: await hashPassword(value.password),
      displayName: value.displayName ?? '',
    })
    console.info(`[auth] new account (password) ${user.id}`)
    await startSession(db, config, user, req, res)
    res.status(201).json({ user: accountView(user) })
  })

  router.post('/login', signInLimit, json, async (req, res) => {
    const { value, error } = loginSchema.validate(req.body)
    if (error) return sendError(res, 400, 'VALIDATION_INVALID')
    const user = await db.User.findOne({ where: { email: value.email } })
    const ok = await verifyPassword(value.password, user?.passwordHash ?? null)
    if (!user || !ok) return sendError(res, 401, 'INVALID_CREDENTIALS')
    await startSession(db, config, user, req, res)
    res.json({ user: accountView(user) })
  })
}

/** E-mail links (sign-in, password reset) and sign-out. */
function emailRoutes(router: Router, db: Database, config: ServerConfig, limits: AuthLimits): void {
  const { json, signInLimit, mailLimit, mailsPerAddress } = limits
  router.post('/email-link', mailLimit, json, async (req: Request, res: Response) => {
    const { value, error } = emailSchema.validate(req.body)
    if (error) return sendError(res, 400, 'VALIDATION_INVALID')
    if (!canSendMail(config)) return sendError(res, 503, 'MAIL_UNAVAILABLE')
    // Same answer either way; the limit only decides whether a mail goes out.
    if (mailsPerAddress(value.email)) {
      const existing = await db.User.findOne({ where: { email: value.email } })
      const link = accountPageLink(
        config,
        'login',
        await createEmailToken(db, value.email, 'login', LINK_VALID_MS),
      )
      signInMail(config, value.email, link, !existing)
    }
    res.status(204).end()
  })

  router.post('/email-link/verify', signInLimit, json, async (req, res) => {
    const { value, error } = tokenSchema.validate(req.body)
    if (error) return sendError(res, 400, 'VALIDATION_INVALID')
    const address = await consumeEmailToken(db, value.token, 'login')
    if (!address) return sendError(res, 400, 'TOKEN_INVALID')
    let user = await db.User.findOne({ where: { email: address } })
    let created = false
    if (!user) {
      user = await createUser(db, address, { emailVerifiedAt: new Date() })
      created = true
      console.info(`[auth] new account (e-mail link) ${user.id}`)
    } else if (!user.emailVerifiedAt) {
      await user.update({ emailVerifiedAt: new Date() })
    }
    await startSession(db, config, user, req, res)
    res.status(created ? 201 : 200).json({ user: accountView(user), created })
  })

  router.post('/password-reset', mailLimit, json, async (req, res) => {
    const { value, error } = emailSchema.validate(req.body)
    if (error) return sendError(res, 400, 'VALIDATION_INVALID')
    if (!canSendMail(config)) return sendError(res, 503, 'MAIL_UNAVAILABLE')
    const user = await db.User.findOne({ where: { email: normalizeEmail(value.email) } })
    if (user && mailsPerAddress(user.email)) {
      const link = accountPageLink(
        config,
        'reset',
        await createEmailToken(db, user.email, 'reset', RESET_VALID_MS),
      )
      resetMail(config, user.email, link)
    }
    res.status(204).end()
  })

  router.post('/password-reset/confirm', signInLimit, json, async (req, res) => {
    const { value, error } = resetSchema.validate(req.body)
    if (error) return sendError(res, 400, 'VALIDATION_INVALID')
    const address = await consumeEmailToken(db, value.token, 'reset')
    const user = address ? await db.User.findOne({ where: { email: address } }) : null
    if (!user) return sendError(res, 400, 'TOKEN_INVALID')
    await user.update({ passwordHash: await hashPassword(value.password), emailVerifiedAt: new Date() })
    // Whoever knew the old password is out now, on every device.
    await db.UserSession.destroy({ where: { userId: user.id } })
    console.info(`[auth] password reset for ${user.id}`)
    await startSession(db, config, user, req, res)
    res.json({ user: accountView(user) })
  })

  router.post('/logout', async (req, res) => {
    const value = cookieValue(req, SESSION_COOKIE)
    if (value) await db.UserSession.destroy({ where: { id: sha256(value) } })
    clearSessionCookie(res, config)
    res.status(204).end()
  })
}
