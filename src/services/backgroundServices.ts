import { hasBackend } from './backend/backendUrl'
import { startVersionCheck } from './versionCheck'

/**
 * What runs in the background once the editor is up, in one lazy chunk so startup pays for one
 * dynamic import (the startup budget is full): the check for a newer deploy (Big win 33) and,
 * in builds with a backend, the account and library sync (Big win 48).
 */
export function startBackgroundServices(): void {
  startVersionCheck()
  if (hasBackend()) {
    void import('./library/librarySync')
      .then(({ startLibrarySync }) => startLibrarySync())
      .catch((error) => console.warn('[library] sync did not start:', error))
  }
}
