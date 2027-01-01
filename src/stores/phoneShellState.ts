import { reactive } from 'vue'

/** The sheets of the phone layout (`components/compact/PhoneSheets.vue`). */
export type PhoneSheetId = 'tracks' | 'song' | 'save' | 'loop' | 'speed'

/** Held sideways: the tools stand beside the tab (the same query as in `compact.css`). */
const LANDSCAPE_QUERY = '(orientation: landscape) and (max-height: 500px)'
/** High enough for the note pad's keys in full rows: with half the screen left to the tab, or beside it. */
const TALL_QUERY = '(min-height: 740px), (orientation: landscape) and (min-height: 372px)'
/** And for its row of recent frets on top. */
const RECENT_FRETS_QUERY = '(min-height: 836px)'

export const phoneShellState = reactive({
  sheet: null as PhoneSheetId | null,
  landscape: false,
  tall: false,
  recentFrets: false,
})

export function openPhoneSheet(sheet: PhoneSheetId): void {
  phoneShellState.sheet = sheet
}

export function closePhoneSheet(): void {
  phoneShellState.sheet = null
}

/** Follows the screen's shape; returns a function that stops following. */
export function watchPhoneScreen(): () => void {
  const landscape = window.matchMedia(LANDSCAPE_QUERY)
  const tall = window.matchMedia(TALL_QUERY)
  const recentFrets = window.matchMedia(RECENT_FRETS_QUERY)
  const queries = [landscape, tall, recentFrets]
  const apply = () => {
    phoneShellState.landscape = landscape.matches
    phoneShellState.tall = tall.matches
    phoneShellState.recentFrets = recentFrets.matches
  }
  apply()
  for (const query of queries) query.addEventListener('change', apply)
  return () => {
    for (const query of queries) query.removeEventListener('change', apply)
  }
}
