import { hasBackend } from './backend/backendUrl'
import { startVersionCheck } from './versionCheck'
import { isShareLinkPage } from '../stores/sharedSongState'

/**
 * What runs in the background once the editor is up, in one lazy chunk so startup pays for one
 * dynamic import (the startup budget is full): the check for a newer deploy (Big win 33) and,
 * in builds with a backend, the account and library sync (Big win 48) and, on a share link's
 * page `/s/<id>`, the shared song (Big win 49); also there the feedback prompt and usage
 * totals (Big win 36).
 */
export function startBackgroundServices(): void {
  startVersionCheck()
  // offline copy, song links, two tabs, keeping the drafts (Big win 22)
  void import('./offline/offlineServices')
    .then(({ startOfflineServices }) => startOfflineServices())
    .catch((error) => console.warn('[offline] did not start:', error))
  if (hasBackend()) {
    // the "How is it going?" prompt and the usage totals (Big win 36)
    void Promise.all([import('./backend/feedbackPrompt'), import('./backend/usage')])
      .then(([{ scheduleFeedbackPrompt }, { startUsageCounts }]) => {
        scheduleFeedbackPrompt()
        startUsageCounts()
      })
      .catch((error) => console.warn('[feedback] did not start:', error))
    void import('./library/librarySync')
      .then(({ startLibrarySync }) => startLibrarySync())
      .catch((error) => console.warn('[library] sync did not start:', error))
    if (isShareLinkPage()) {
      void import('./sharing/sharedSongView')
        .then(({ openSharedSongFromPage }) => openSharedSongFromPage())
        .catch((error) => console.warn('[share] the shared song did not open:', error))
    }
  }
}
