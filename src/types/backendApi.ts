/**
 * The contract between the app and the backend (`server/`, Big win 47): request bodies,
 * answers and limits. The server imports this file too, so both sides validate the same sizes.
 */

/** `POST /api/reports`: an error the app didn't catch. Never contains song data. */
export interface ErrorReportPayload {
  /** The error's message. */
  message: string
  /** The stack trace as the browser gives it ('' when there is none). */
  stack?: string
  /** Where the error came from: Vue's error handler, `window.onerror` or an unhandled promise rejection. */
  source?: ErrorReportSource
  /** `__APP_VERSION__`, e.g. `0.0.0+d314e4b`. */
  appVersion: string
  /** `compact` (phone), `tablet` or `desktop` (`sheetFitMode`). */
  layout?: string
}

export type ErrorReportSource = 'vue' | 'window' | 'promise' | 'other'

/** `POST /api/feedback`: the "How is it going?" form in the About dialog. */
export interface FeedbackPayload {
  message: string
  /** Optional e-mail address or name, only if the user wants an answer. */
  contact?: string
  mood?: FeedbackMood
  appVersion: string
}

export type FeedbackMood = 'happy' | 'neutral' | 'unhappy'

/** `GET /api/health`. */
export interface HealthResponse {
  status: 'ok' | 'error'
  db: 'ok' | 'error'
  /** Seconds since the server process started. */
  uptime: number
  /** The server bundle's version, the same scheme as `__APP_VERSION__`. */
  version: string
  time: string
}

/** Every error answer is `{ code }`; the app shows its own text for it. */
export type ApiErrorCode =
  | 'VALIDATION_INVALID'
  | 'PAYLOAD_TOO_LARGE'
  | 'RATE_LIMITED'
  | 'NOT_FOUND'
  | 'UNAUTHORIZED'
  | 'INTERNAL_ERROR'
  // Big win 48
  | 'INVALID_CREDENTIALS'
  | 'EMAIL_TAKEN'
  | 'TOKEN_INVALID'
  | 'MAIL_UNAVAILABLE'
  | 'QUOTA_EXCEEDED'
  | 'SONG_INVALID'
  | 'CONFLICT'
  | 'CSRF'

export interface ApiError {
  code: ApiErrorCode
}

/** Size limits both sides apply (characters). The app truncates, the server rejects longer. */
export const REPORT_LIMITS = {
  message: 1000,
  stack: 8000,
  appVersion: 64,
  layout: 16,
} as const

export const FEEDBACK_LIMITS = {
  message: 4000,
  contact: 200,
  appVersion: 64,
} as const

// ---------------------------------------------------------------------------------------------
// Accounts, song library and sync (Big win 48). Every request that changes something sends the
// header `X-Requested-With: SereneTab` (a custom header can't be sent cross-site without CORS,
// which the server doesn't allow: the CSRF guard next to the SameSite session cookie).

export const CSRF_HEADER = 'X-Requested-With'
export const CSRF_VALUE = 'SereneTab'

/** The signed-in user as the app sees it. */
export interface AccountUser {
  id: string
  email: string
  displayName: string
  /** False for accounts that only ever signed in by e-mail link. */
  hasPassword: boolean
  createdAt: string
}

/** `GET /api/auth/options`: what this server offers (e-mail links need a mail server). */
export interface AuthOptions {
  emailLinks: boolean
}

export interface SignupPayload {
  email: string
  password: string
  displayName?: string
}

export interface LoginPayload {
  email: string
  password: string
}

/** `POST /api/auth/email-link`: a sign-in link (also creates the account on first use). */
export interface EmailLinkPayload {
  email: string
}

export interface TokenPayload {
  token: string
}

export interface PasswordResetConfirmPayload {
  token: string
  password: string
}

/** `PATCH /api/account`. A new password needs the current one when the account has one. */
export interface AccountUpdatePayload {
  displayName?: string
  currentPassword?: string
  newPassword?: string
}

/** `DELETE /api/account`: the e-mail address typed again as confirmation. */
export interface AccountDeletePayload {
  email: string
}

/** One signed-in device (`GET /api/account/sessions`). */
export interface AccountSession {
  id: string
  browser: string
  os: string
  device: string
  createdAt: string
  lastSeenAt: string
  current: boolean
}

/** A library song without its content. */
export interface LibrarySongMeta {
  id: string
  title: string
  artist: string
  trackCount: number
  /** '' = no folder. */
  folder: string
  tags: string[]
  /** Increases by one with every saved version of the content. */
  revision: number
  sizeBytes: number
  createdAt: string
  updatedAt: string
  /** Set on deleted songs, which `GET /api/songs?since=` still lists so other devices learn of it. */
  deletedAt?: string | null
}

export interface LibraryUsage {
  songs: number
  bytes: number
  maxSongs: number
  maxBytes: number
}

/** `GET /api/songs`. */
export interface LibraryListResponse {
  songs: LibrarySongMeta[]
  usage: LibraryUsage
  serverTime: string
}

/** `GET /api/songs/:id` and `GET /api/songs/:id/revisions/:revision`. */
export interface LibrarySongResponse {
  song: LibrarySongMeta
  /** The .gt file (LZ-compressed bytes), base64. */
  data: string
}

/** `POST /api/songs`. Title, artist and tracks are read from the file itself. */
export interface LibrarySongCreatePayload {
  data: string
  folder?: string
  tags?: string[]
  /** Shown in the version history ("Chrome on Android"). */
  device?: string
}

/** `PUT /api/songs/:id`: a new version, only if the server still has `baseRevision`. */
export interface LibrarySongUpdatePayload {
  data: string
  baseRevision: number
  device?: string
}

/** `PATCH /api/songs/:id`. */
export interface LibrarySongPatchPayload {
  folder?: string
  tags?: string[]
}

export interface LibraryRevision {
  revision: number
  sizeBytes: number
  device: string
  createdAt: string
}

/** The answer to a `PUT` whose base revision is no longer the latest (409). */
export interface LibraryConflict {
  code: 'CONFLICT'
  song: LibrarySongMeta
}

export const LIBRARY_LIMITS = {
  /** Compressed .gt bytes per song. */
  songBytes: 4 * 1024 * 1024,
  folder: 100,
  tag: 40,
  tags: 20,
  device: 100,
  displayName: 100,
  email: 254,
  passwordMin: 8,
  passwordMax: 200,
} as const
