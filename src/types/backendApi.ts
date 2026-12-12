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
