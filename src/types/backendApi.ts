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

/**
 * What the usage totals count (Big win 36): the app opening (`start`; `phone` when it opens in
 * the phone layout), the first Play, and the first time each feature opens in a page load.
 */
export const USAGE_EVENTS = [
  'start',
  'phone',
  'play',
  'arrange',
  'audio-export',
  'drum-grid',
  'examples',
  'jam',
  'library',
  'listen',
  'mixer',
  'practice',
  'recording',
  'share',
  'song-sheet',
  'tuner',
  'video-export',
  'writing',
] as const

export type UsageEvent = (typeof USAGE_EVENTS)[number]

/** `POST /api/usage`: only names from the list above; no id, no time, nothing about the visitor. */
export interface UsagePayload {
  events: UsageEvent[]
}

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
  // Big win 49
  | 'SHARE_EXPIRED'
  | 'SHARE_TAKEN_DOWN'
  | 'SHARE_BLOCKED'
  | 'SHARE_LIMIT'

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

// ---------------------------------------------------------------------------------------------
// Short share links (Big win 49). A share is an unguessable id for one library song: `/s/<id>`
// shows its newest version read-only, optionally at a bar, with a loop and a speed. The owner
// can turn it off (delete) or let it expire; the site owner can take it down after a report.

/** Where a shared song opens (bars 0-based; speed in percent of the song's tempo). */
export interface ShareView {
  /** The bar the cursor starts at. */
  bar?: number | null
  loop?: { start: number; end: number } | null
  speed?: number | null
}

/** A share as its owner sees it (`GET /api/songs/:id/shares`). */
export interface ShareMeta extends ShareView {
  id: string
  songId: string
  /** ISO time; null = never expires. */
  expiresAt: string | null
  /** Set when the site owner took the link down after a report; it no longer opens. */
  takenDownAt: string | null
  views: number
  /** The song version the preview image was drawn from (null: no image yet). */
  previewRevision: number | null
  createdAt: string
}

/** `POST /api/songs/:id/shares` and `PATCH /api/shares/:id`. */
export interface ShareCreatePayload extends ShareView {
  /** Days until the link stops working; null or missing = never. */
  expiresInDays?: number | null
}

/** `PUT /api/shares/:id/preview`: the first row of the tab as a PNG or JPEG, base64. */
export interface SharePreviewPayload {
  data: string
  revision: number
}

/** `GET /api/public/shares/:id`: what a viewer gets. No owner e-mail, no library metadata. */
export interface SharedSongResponse {
  share: ShareView & {
    id: string
    title: string
    artist: string
    trackCount: number
    revision: number
    /** The owner's display name ('' when they set none). */
    sharedBy: string
    updatedAt: string
    expiresAt: string | null
  }
  /** The .gt file (LZ-compressed bytes), base64. */
  data: string
}

export type ShareReportReason = 'copyright' | 'abuse' | 'other'

/** `POST /api/public/shares/:id/report`. */
export interface ShareReportPayload {
  reason: ShareReportReason
  message: string
  /** Optional e-mail address, for an answer. */
  contact?: string
}

export const SHARE_LIMITS = {
  /** Links per song that still open (not expired, not taken down). */
  perSong: 10,
  /** Links per user in all. */
  perUser: 200,
  maxDays: 365,
  speedMin: 25,
  speedMax: 150,
  /** Preview image bytes. */
  previewBytes: 512 * 1024,
  reportMessage: 2000,
  reportContact: 200,
  takedownReason: 200,
} as const

/** Ids are 16 characters of base64url (96 random bits). */
export const SHARE_ID_PATTERN = /^[A-Za-z0-9_-]{16}$/
