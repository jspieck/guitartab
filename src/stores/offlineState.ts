import { reactive } from 'vue'

/**
 * Offline support (Big win 22), as the footer shows it. Filled by the lazy
 * `services/offline/serviceWorkerClient.ts`; stays all false on the dev server (no service worker).
 */
export const offlineState = reactive({
  /** the browser says it has a connection */
  online: typeof navigator === 'undefined' ? true : navigator.onLine !== false,
  /** a service worker holds the app's files: the editor opens without a connection */
  app: false,
  /** the instruments are stored too: playback works offline */
  soundFont: false,
})
