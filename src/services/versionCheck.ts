import { showNotification } from '../stores/notificationState'
import { reloadKeepingSong } from './songAutosave'

/**
 * "A new version is available" (Big win 33). Each deploy writes `version.json` next to
 * index.html (site/appVersion.ts); an open tab reads it every 30 minutes and when it comes back
 * into view, and offers a reload when the deployed version differs from its own. The reload
 * keeps the open song (`reloadKeepingSong`), and the What's-new dialog then shows the changes.
 * Offline or a missing file: nothing happens.
 */

export const VERSION_URL = `${import.meta.env.BASE_URL}version.json`
export const POLL_INTERVAL_MS = 30 * 60_000
/** A tab switched to and fro checks at most this often. */
export const FOCUS_MIN_INTERVAL_MS = 5 * 60_000
/** The same new version is announced again only after this long (the banner hides itself). */
export const REMIND_INTERVAL_MS = 30 * 60_000

export interface DeployedVersion {
  version: string
  changelog?: string
}

/** Reads the deployed version; null when it can't be read (offline, 404, garbage). */
export async function fetchDeployedVersion(fetcher: typeof fetch = fetch): Promise<DeployedVersion | null> {
  try {
    const response = await fetcher(`${VERSION_URL}?t=${Date.now()}`, { cache: 'no-store' })
    if (!response.ok) return null
    const data = (await response.json()) as Partial<DeployedVersion> | null
    return typeof data?.version === 'string' && data.version !== ''
      ? { version: data.version, changelog: data.changelog }
      : null
  } catch {
    return null
  }
}

export interface VersionChecker {
  /** Checks now (unless one is running); resolves to the newer version, or null. */
  check(now?: number): Promise<string | null>
  /** For focus/visibility: checks only if the last check is old enough. */
  checkIfDue(now?: number): Promise<string | null>
}

export function createVersionChecker(
  current: string,
  options: {
    fetchVersion?: () => Promise<DeployedVersion | null>
    announce?: (version: string) => void
  } = {},
): VersionChecker {
  const fetchVersion = options.fetchVersion ?? (() => fetchDeployedVersion())
  const announce = options.announce ?? announceNewVersion
  let lastCheckAt = -Infinity
  let running: Promise<string | null> | null = null
  const announcedAt = new Map<string, number>()

  const check = (now = Date.now()): Promise<string | null> => {
    if (running) return running
    lastCheckAt = now
    running = fetchVersion()
      .then((deployed) => {
        if (!deployed || deployed.version === current) return null
        const last = announcedAt.get(deployed.version) ?? -Infinity
        if (now - last >= REMIND_INTERVAL_MS) {
          announcedAt.set(deployed.version, now)
          announce(deployed.version)
        }
        return deployed.version
      })
      .finally(() => {
        running = null
      })
    return running
  }

  return {
    check,
    checkIfDue: (now = Date.now()) =>
      now - lastCheckAt >= FOCUS_MIN_INTERVAL_MS ? check(now) : Promise.resolve(null),
  }
}

function announceNewVersion(): void {
  showNotification('A new version is available. Your song stays open.', 'info', {
    label: 'Reload',
    run: () => void reloadKeepingSong(),
  })
}

let started: VersionChecker | null = null

/** Starts polling (once per page). The first check waits a little: startup comes first. */
export function startVersionCheck(firstCheckDelayMs = 60_000): VersionChecker {
  if (started) return started
  const checker = createVersionChecker(__APP_VERSION__)
  started = checker
  setTimeout(() => void checker.check(), firstCheckDelayMs)
  setInterval(() => void checker.check(), POLL_INTERVAL_MS)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void checker.checkIfDue()
  })
  window.addEventListener('focus', () => void checker.checkIfDue())
  return started
}

/** The running checker (e2e tests call `check()` on it instead of waiting 30 minutes). */
export function versionChecker(): VersionChecker | null {
  return started
}
