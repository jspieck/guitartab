import { REPORT_LIMITS, type ErrorReportPayload, type ErrorReportSource } from '../../types/backendApi'
import { sheetFitMode } from '../../stores/layoutModeState'
import Settings from '../../stores/settingsState'
import { backendEndpoint, postJson } from './backendUrl'

/**
 * Sends errors nothing else caught to the backend (`POST /api/reports`, Big win 47): the
 * message, the stack, the app version, the layout and (from the request) the browser. Never
 * song data. Loaded lazily by `globalErrors.ts`, only when the build has a backend; the user
 * turns it off in About (`Settings.errorReports`).
 *
 * Per page load: each distinct error once, at most MAX_PER_SESSION in all, so an error in a
 * render loop costs one request.
 */

const MAX_PER_SESSION = 5

const sent = new Set<string>()

function truncate(text: string, limit: number): string {
  return text.length > limit ? text.slice(0, limit) : text
}

export function buildErrorReport(error: unknown, source: ErrorReportSource): ErrorReportPayload | null {
  const message =
    error instanceof Error ? error.message || error.name : typeof error === 'string' ? error : ''
  if (!message.trim()) return null
  const stack = error instanceof Error ? (error.stack ?? '') : ''
  return {
    message: truncate(message, REPORT_LIMITS.message),
    stack: truncate(stack, REPORT_LIMITS.stack),
    source,
    appVersion: truncate(__APP_VERSION__, REPORT_LIMITS.appVersion),
    layout: sheetFitMode(),
  }
}

/** Returns whether a report went out (for tests); failures stay silent. */
export async function sendErrorReport(error: unknown, source: ErrorReportSource = 'other'): Promise<boolean> {
  if (!Settings.errorReports) return false
  const url = backendEndpoint('reports')
  if (!url) return false
  const report = buildErrorReport(error, source)
  if (!report) return false
  const key = `${report.message}\n${report.stack?.split('\n')[1] ?? ''}`
  if (sent.has(key) || sent.size >= MAX_PER_SESSION) return false
  sent.add(key)
  const status = await postJson(url, report)
  return status >= 200 && status < 300
}

/** For tests. */
export function resetSentReports(): void {
  sent.clear()
}
