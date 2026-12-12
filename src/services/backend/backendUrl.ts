/**
 * Where the backend (`server/`, Big win 47) lives: `VITE_BACKEND_URL` at build time, `/` when
 * it runs on the same origin as the app (the netcup setup), or a full URL. Unset (the default
 * for the dev server, unit tests and e2e) means there is no backend: nothing is ever sent and
 * the feedback form and the report switch stay hidden. The editor never needs it.
 */

export function backendBase(raw: string | undefined = import.meta.env.VITE_BACKEND_URL): string | null {
  const value = raw?.trim()
  if (!value) return null
  return value.endsWith('/') ? value : `${value}/`
}

/** The URL of an API path (`reports` → `/api/reports`), or null without a backend. */
export function backendEndpoint(path: string, raw?: string): string | null {
  const base = backendBase(raw === undefined ? import.meta.env.VITE_BACKEND_URL : raw)
  return base ? `${base}api/${path}` : null
}

export function hasBackend(): boolean {
  return backendBase() !== null
}

/** POSTs JSON; resolves to the status (0 when the network or the timeout failed). Never throws. */
export async function postJson(url: string, body: unknown, timeoutMs = 10_000): Promise<number> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      // Survives a page that is being closed (an error right before a reload).
      keepalive: true,
      credentials: 'omit',
      signal: controller.signal,
    })
    return response.status
  } catch {
    return 0
  } finally {
    clearTimeout(timer)
  }
}
