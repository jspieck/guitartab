import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { backendBase, backendEndpoint, postJson } from '../src/services/backend/backendUrl'
import { buildErrorReport, resetSentReports, sendErrorReport } from '../src/services/backend/errorReports'
import { sendFeedback } from '../src/services/backend/feedback'
import { reportUnexpectedError, resetErrorBannerThrottle } from '../src/services/globalErrors'
import { hideNotification } from '../src/stores/notificationState'
import Settings from '../src/stores/settingsState'
import { REPORT_LIMITS } from '../src/types/backendApi'

/** The app's side of the backend (Big win 47): error reports and feedback. */

function mockFetch(status = 204) {
  const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => new Response(null, { status }))
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

const bodyOf = (fetchMock: ReturnType<typeof mockFetch>, call = 0) =>
  JSON.parse(String(fetchMock.mock.calls[call][1]?.body)) as Record<string, unknown>

beforeEach(() => {
  resetSentReports()
  Settings.errorReports = true
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('backend address', () => {
  it('is off without VITE_BACKEND_URL (dev server, unit tests, e2e)', () => {
    expect(import.meta.env.VITE_BACKEND_URL).toBeUndefined()
    expect(backendBase()).toBeNull()
    expect(backendEndpoint('reports')).toBeNull()
  })

  it('takes the same origin or a full URL', () => {
    expect(backendEndpoint('reports', '/')).toBe('/api/reports')
    expect(backendEndpoint('feedback', 'https://api.example.org')).toBe(
      'https://api.example.org/api/feedback',
    )
    expect(backendBase('  ')).toBeNull()
  })

  it('postJson answers 0 instead of throwing when the network fails', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Promise.reject(new TypeError('Failed to fetch'))),
    )
    expect(await postJson('/api/x', {})).toBe(0)
  })
})

describe('error reports', () => {
  it('carry message, stack, source, version and layout, and nothing else', () => {
    const error = new Error('boom')
    const report = buildErrorReport(error, 'vue')
    expect(Object.keys(report ?? {}).sort()).toEqual(['appVersion', 'layout', 'message', 'source', 'stack'])
    expect(report).toMatchObject({
      message: 'boom',
      source: 'vue',
      appVersion: __APP_VERSION__,
      layout: 'desktop',
    })
    expect(report?.stack).toContain('boom')
  })

  it('are cut to the server limits and skipped without a message', () => {
    const long = new Error('x'.repeat(5000))
    long.stack = 'y'.repeat(20_000)
    const report = buildErrorReport(long, 'window')
    expect(report?.message).toHaveLength(REPORT_LIMITS.message)
    expect(report?.stack).toHaveLength(REPORT_LIMITS.stack)
    expect(buildErrorReport(undefined, 'promise')).toBeNull()
    expect(buildErrorReport('  ', 'promise')).toBeNull()
  })

  it('are not sent without a backend', async () => {
    const fetchMock = mockFetch()
    expect(await sendErrorReport(new Error('boom'))).toBe(false)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('are sent once per distinct error, at most five per page load', async () => {
    vi.stubEnv('VITE_BACKEND_URL', '/')
    const fetchMock = mockFetch()
    const error = new Error('boom')
    expect(await sendErrorReport(error, 'window')).toBe(true)
    expect(await sendErrorReport(error, 'window')).toBe(false)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0][0]).toBe('/api/reports')
    expect(bodyOf(fetchMock)).toMatchObject({ message: 'boom', source: 'window' })
    for (let i = 0; i < 10; i++) await sendErrorReport(new Error(`other ${i}`))
    expect(fetchMock).toHaveBeenCalledTimes(5)
  })

  it('respect the opt-out', async () => {
    vi.stubEnv('VITE_BACKEND_URL', '/')
    const fetchMock = mockFetch()
    Settings.errorReports = false
    expect(await sendErrorReport(new Error('boom'))).toBe(false)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('fail silently when the server is down', async () => {
    vi.stubEnv('VITE_BACKEND_URL', '/')
    mockFetch(503)
    expect(await sendErrorReport(new Error('boom'))).toBe(false)
  })
})

describe('the global error handler', () => {
  beforeEach(() => {
    resetErrorBannerThrottle()
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })
  afterEach(() => hideNotification())

  it('sends uncaught errors to the backend when there is one', async () => {
    vi.stubEnv('VITE_BACKEND_URL', '/')
    const fetchMock = mockFetch()
    reportUnexpectedError(new Error('render failed'), 1000, 'vue')
    await vi.dynamicImportSettled()
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
    expect(bodyOf(fetchMock)).toMatchObject({ message: 'render failed', source: 'vue' })
  })

  it('does not report failed chunk loads, nor anything without a backend', async () => {
    const fetchMock = mockFetch()
    reportUnexpectedError(new Error('no backend'), 1000)
    vi.stubEnv('VITE_BACKEND_URL', '/')
    reportUnexpectedError(new TypeError('Failed to fetch dynamically imported module: /assets/x.js'), 20_000)
    await vi.dynamicImportSettled()
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('feedback', () => {
  it('posts message, contact and mood', async () => {
    vi.stubEnv('VITE_BACKEND_URL', '/')
    const fetchMock = mockFetch()
    expect(await sendFeedback({ message: '  Great app  ', contact: ' me@example.org ', mood: 'happy' })).toBe(
      'sent',
    )
    expect(fetchMock.mock.calls[0][0]).toBe('/api/feedback')
    expect(bodyOf(fetchMock)).toEqual({
      message: 'Great app',
      contact: 'me@example.org',
      mood: 'happy',
      appVersion: __APP_VERSION__,
    })
  })

  it('tells empty, rate-limited, failed and unavailable apart', async () => {
    expect(await sendFeedback({ message: 'hi' })).toBe('unavailable')
    vi.stubEnv('VITE_BACKEND_URL', '/')
    mockFetch()
    expect(await sendFeedback({ message: '   ' })).toBe('invalid')
    mockFetch(429)
    expect(await sendFeedback({ message: 'hi' })).toBe('rate-limited')
    mockFetch(500)
    expect(await sendFeedback({ message: 'hi' })).toBe('failed')
  })
})
