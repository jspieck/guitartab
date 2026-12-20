import { reactive } from 'vue'

/**
 * A song opened from a share link (`/s/<id>`, Big win 49): App.vue shows the viewer's banner
 * while `id` is set; the lazy `services/sharing/sharedSongView.ts` fills it.
 */
export const sharedSongState = reactive({
  /** The share being viewed; null when the editor shows the user's own song. */
  id: null as string | null,
  status: 'loading' as 'loading' | 'ready' | 'error',
  /** Why the link didn't open (status 'error'). */
  error: '',
  title: '',
  artist: '',
  /** The owner's display name ('' when they set none). */
  sharedBy: '',
})

/** The page is a share link (`/s/<id>`): startup shows its song instead of the demo or a draft. */
export function isShareLinkPage(pathname = globalThis.location?.pathname ?? ''): boolean {
  return pathname.startsWith('/s/')
}

/** The address carries a song link without an account (`#song=…`, Big win 22). */
export function isSongLinkAddress(hash = globalThis.location?.hash ?? ''): boolean {
  return hash.startsWith('#song=')
}
