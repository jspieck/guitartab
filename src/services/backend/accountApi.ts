import {
  CSRF_HEADER,
  CSRF_VALUE,
  type AccountSession,
  type AccountUpdatePayload,
  type AccountUser,
  type ApiErrorCode,
  type AuthOptions,
  type LibraryConflict,
  type LibraryListResponse,
  type LibraryRevision,
  type LibrarySongMeta,
  type LibrarySongPatchPayload,
  type LibrarySongResponse,
  type LibraryUsage,
  type ShareCreatePayload,
  type SharedSongResponse,
  type ShareMeta,
  type ShareReportPayload,
} from '../../types/backendApi'
import { backendEndpoint } from './backendUrl'

/**
 * The client of the account and library API (Big win 48), shared by the editor's library
 * (lazy `library` chunk) and the account page (`account.html`). It imports nothing of the
 * editor, so the account page stays small. Requests send the session cookie
 * (`credentials: 'include'`) and the CSRF header; they never throw: a failed request is
 * `{ ok: false, code }`, with `code: 'NETWORK'` when the server wasn't reached (offline).
 */

export type ApiResult<T> =
  | { ok: true; status: number; data: T }
  | { ok: false; status: number; code: ApiErrorCode | 'NETWORK'; body?: unknown }

export async function apiRequest<T>(
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  path: string,
  body?: unknown,
  timeoutMs = 20_000,
): Promise<ApiResult<T>> {
  const url = backendEndpoint(path)
  if (!url) return { ok: false, status: 0, code: 'NETWORK' }
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const headers: Record<string, string> = { [CSRF_HEADER]: CSRF_VALUE }
    if (body !== undefined) headers['Content-Type'] = 'application/json'
    const response = await fetch(url, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: 'include',
      cache: 'no-store',
      signal: controller.signal,
    })
    const text = await response.text()
    let parsed: unknown = undefined
    try {
      parsed = text ? JSON.parse(text) : undefined
    } catch {
      parsed = undefined
    }
    if (response.ok) return { ok: true, status: response.status, data: parsed as T }
    const code = (parsed as { code?: ApiErrorCode } | undefined)?.code ?? 'INTERNAL_ERROR'
    return { ok: false, status: response.status, code, body: parsed }
  } catch {
    return { ok: false, status: 0, code: 'NETWORK' }
  } finally {
    clearTimeout(timer)
  }
}

/** The text the app shows for an error code (the server answers only with the code). */
const ERROR_TEXTS: Partial<Record<ApiErrorCode | 'NETWORK', string>> = {
  NETWORK: "Couldn't reach the server. Check your connection and try again.",
  INVALID_CREDENTIALS: "That e-mail address and password don't match.",
  EMAIL_TAKEN: 'There is already an account for this address. Sign in, or ask for a sign-in link.',
  TOKEN_INVALID: 'This link has expired or was used already. Ask for a new one.',
  MAIL_UNAVAILABLE: "The server can't send e-mails right now. Use your password, or try later.",
  QUOTA_EXCEEDED: 'Your library is full. Delete songs you no longer need to make room.',
  SONG_INVALID: "The server couldn't read this song file.",
  PAYLOAD_TOO_LARGE: 'This song is too large for the library.',
  RATE_LIMITED: 'Too many attempts. Wait a few minutes and try again.',
  UNAUTHORIZED: 'You are signed out. Sign in again.',
  VALIDATION_INVALID: 'Please check what you entered.',
  NOT_FOUND: 'Not found (it may have been deleted).',
  CONFLICT: 'This song was changed on another device.',
  SHARE_EXPIRED: 'This shared song has expired. Ask the person who shared it for a new link.',
  SHARE_TAKEN_DOWN: 'This shared song is no longer available.',
  SHARE_BLOCKED: 'A link to this song was taken down after a report, so it can’t be shared again.',
  SHARE_LIMIT: 'This song has as many links as it can have. Turn one off to make a new one.',
}

export function errorText(code: ApiErrorCode | 'NETWORK'): string {
  return ERROR_TEXTS[code] ?? 'Something went wrong on the server. Try again later.'
}

export const accountApi = {
  options: () => apiRequest<AuthOptions>('GET', 'auth/options'),
  me: () => apiRequest<{ user: AccountUser }>('GET', 'auth/me'),
  signup: (email: string, password: string, displayName = '') =>
    apiRequest<{ user: AccountUser }>('POST', 'auth/signup', { email, password, displayName }),
  login: (email: string, password: string) =>
    apiRequest<{ user: AccountUser }>('POST', 'auth/login', { email, password }),
  emailLink: (email: string) => apiRequest<void>('POST', 'auth/email-link', { email }),
  verifyEmailLink: (token: string) =>
    apiRequest<{ user: AccountUser; created: boolean }>('POST', 'auth/email-link/verify', { token }),
  requestReset: (email: string) => apiRequest<void>('POST', 'auth/password-reset', { email }),
  confirmReset: (token: string, password: string) =>
    apiRequest<{ user: AccountUser }>('POST', 'auth/password-reset/confirm', { token, password }),
  logout: () => apiRequest<void>('POST', 'auth/logout'),
  account: () => apiRequest<{ user: AccountUser; usage: LibraryUsage }>('GET', 'account'),
  update: (changes: AccountUpdatePayload) => apiRequest<{ user: AccountUser }>('PATCH', 'account', changes),
  sessions: () => apiRequest<{ sessions: AccountSession[] }>('GET', 'account/sessions'),
  revokeSession: (id: string) => apiRequest<void>('DELETE', `account/sessions/${encodeURIComponent(id)}`),
  revokeOtherSessions: () => apiRequest<void>('POST', 'account/sessions/revoke-others'),
  /** A plain link (the browser downloads the zip with the cookie). */
  exportUrl: () => backendEndpoint('account/export'),
  deleteAccount: (email: string) => apiRequest<void>('DELETE', 'account', { email }),
}

const songPath = (id: string, rest = '') => `songs/${encodeURIComponent(id)}${rest}`

export const libraryApi = {
  list: (query: { q?: string; folder?: string; since?: string } = {}) => {
    const params = new URLSearchParams(
      Object.entries(query).filter(([, value]) => value !== undefined) as string[][],
    )
    const search = params.toString()
    return apiRequest<LibraryListResponse>('GET', search ? `songs?${search}` : 'songs')
  },
  get: (id: string) => apiRequest<LibrarySongResponse>('GET', songPath(id)),
  meta: (id: string) => apiRequest<{ song: LibrarySongMeta }>('GET', songPath(id, '/meta')),
  create: (data: string, options: { folder?: string; tags?: string[]; device?: string } = {}) =>
    apiRequest<{ song: LibrarySongMeta }>('POST', 'songs', { data, ...options }, 60_000),
  update: (id: string, data: string, baseRevision: number, device = '') =>
    apiRequest<{ song: LibrarySongMeta }>('PUT', songPath(id), { data, baseRevision, device }, 60_000),
  patch: (id: string, changes: LibrarySongPatchPayload) =>
    apiRequest<{ song: LibrarySongMeta }>('PATCH', songPath(id), changes),
  remove: (id: string) => apiRequest<void>('DELETE', songPath(id)),
  revisions: (id: string) => apiRequest<{ revisions: LibraryRevision[] }>('GET', songPath(id, '/revisions')),
  revision: (id: string, revision: number) =>
    apiRequest<LibrarySongResponse>('GET', songPath(id, `/revisions/${revision}`)),
  restore: (id: string, revision: number) =>
    apiRequest<{ song: LibrarySongMeta }>('POST', songPath(id, `/revisions/${revision}/restore`)),
}

const sharePath = (id: string, rest = '') => `shares/${encodeURIComponent(id)}${rest}`

/** Share links (Big win 49): the owner's side needs a session, reading and reporting don't. */
export const shareApi = {
  list: (songId: string) =>
    apiRequest<{ shares: ShareMeta[] }>('GET', `shares?songId=${encodeURIComponent(songId)}`),
  create: (songId: string, options: ShareCreatePayload = {}) =>
    apiRequest<{ share: ShareMeta }>('POST', 'shares', { songId, ...options }),
  update: (id: string, changes: ShareCreatePayload) =>
    apiRequest<{ share: ShareMeta }>('PATCH', sharePath(id), changes),
  remove: (id: string) => apiRequest<void>('DELETE', sharePath(id)),
  uploadPreview: (id: string, data: string, revision: number) =>
    apiRequest<{ share: ShareMeta }>('PUT', sharePath(id, '/preview'), { data, revision }, 60_000),
  open: (id: string) => apiRequest<SharedSongResponse>('GET', `public/${sharePath(id)}`, undefined, 60_000),
  report: (id: string, report: ShareReportPayload) =>
    apiRequest<void>('POST', `public/${sharePath(id, '/report')}`, report),
}

/** The address of a share link (`/s/<id>` on the site that serves the app). */
export function shareUrl(
  id: string,
  origin = typeof location === 'undefined' ? '' : location.origin,
): string {
  return `${origin}/s/${id}`
}

/** The share id in a page path (`/s/<id>`), or null. */
export function shareIdFromPath(pathname: string): string | null {
  return /^\/s\/([A-Za-z0-9_-]{16})\/?$/.exec(pathname)?.[1] ?? null
}

/** The server's copy in a 409 answer. */
export function conflictSong(result: ApiResult<unknown>): LibrarySongMeta | null {
  if (result.ok || result.code !== 'CONFLICT') return null
  return (result.body as LibraryConflict | undefined)?.song ?? null
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk))
  }
  return btoa(binary)
}

export function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

/** "Chrome on Windows": shown in a song's version history. */
export function deviceLabel(userAgent = typeof navigator === 'undefined' ? '' : navigator.userAgent): string {
  const browsers: [RegExp, string][] = [
    [/Edg(e|A|iOS)?\//, 'Edge'],
    [/OPR\/|Opera/, 'Opera'],
    [/Firefox\/|FxiOS\//, 'Firefox'],
    [/Chrome\/|CriOS\//, 'Chrome'],
    [/Safari\//, 'Safari'],
  ]
  const systems: [RegExp, string][] = [
    [/iPad/, 'iPad'],
    [/iPhone|iPod/, 'iPhone'],
    [/Android/, 'Android'],
    [/Windows/, 'Windows'],
    [/CrOS/, 'ChromeOS'],
    [/Mac OS X|Macintosh/, 'Mac'],
    [/Linux/, 'Linux'],
  ]
  const browser = browsers.find(([pattern]) => pattern.test(userAgent))?.[1]
  const system = systems.find(([pattern]) => pattern.test(userAgent))?.[1]
  if (browser && system) return `${browser} on ${system}`
  return browser ?? system ?? ''
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}
