import { reactive } from 'vue'

/** Up to this width the app uses the compact (phone) layout. */
export const COMPACT_MAX_WIDTH = 899
/** Up to this width (tablets in landscape) the desktop layout fits the sheet to the window. */
export const TABLET_MAX_WIDTH = 1199
// A big phone held sideways is wider than that (915 px) but only ~410 px high, too low for the
// desktop toolbar and sequencer. A laptop window can be that low too, so touch screens only.
const COMPACT_QUERY = `(max-width: ${COMPACT_MAX_WIDTH}px), (max-height: 500px) and (pointer: coarse)`
const TABLET_QUERY = `(max-width: ${TABLET_MAX_WIDTH}px)`
// `?layout=compact` / `?layout=desktop` force a layout, e.g. to try the phone layout on a desktop.
const LAYOUT_PARAM = 'layout'

/** What the phone's bottom bar has chosen: the player, the note pad or the practice tools. */
export type PhoneMode = 'play' | 'edit' | 'practice'

export interface LayoutModeState {
  /** Phone layout: tab full width, the player below it, desktop chrome hidden. */
  compact: boolean
  /** Always 'play' outside the phone layout. */
  mode: PhoneMode
  /** Phone layout with the touch note pad open (mode 'edit'). */
  readonly editing: boolean
  /** The phone's song plays and its bars are out of the way (services/phonePlaying/autoHide.ts). */
  reading: boolean
  /** The phone's start screen covers the song: since the app opened, or from the song menu. */
  home: 'start' | 'menu' | null
  /** Desktop layout on a narrow screen: the sheet follows the window width. */
  tablet: boolean
  /** The phone's song is laid out like the desktop's paper for a moment (print, PDF, video). */
  paper: boolean
}

export const layoutModeState = reactive<LayoutModeState>({
  compact: false,
  mode: 'play',
  get editing(): boolean {
    return this.mode === 'edit'
  },
  reading: false,
  home: null,
  tablet: false,
  paper: false,
})

/**
 * The music is drawn for a phone: no title (it is in the top row), chord diagrams once at the
 * top and only their names in the rows.
 */
export function phoneMusic(): boolean {
  return layoutModeState.compact && !layoutModeState.paper
}

/** How the tab sheet is sized: fitted to the screen (phone, tablet) or the fixed desktop sheet. */
export function sheetFitMode(
  state: Pick<LayoutModeState, 'compact' | 'tablet'> = layoutModeState,
): 'compact' | 'tablet' | 'desktop' {
  if (state.compact) return 'compact'
  return state.tablet ? 'tablet' : 'desktop'
}

function forcedLayout(): 'compact' | 'desktop' | null {
  if (typeof location === 'undefined') return null
  const value = new URLSearchParams(location.search).get(LAYOUT_PARAM)
  return value === 'compact' || value === 'desktop' ? value : null
}

export function isCompactViewport(matches: boolean, forced = forcedLayout()): boolean {
  if (forced != null) return forced === 'compact'
  return matches
}

export function setCompactLayout(compact: boolean): void {
  layoutModeState.compact = compact
  if (!compact) {
    layoutModeState.mode = 'play'
    layoutModeState.home = null
  }
}

export function setPhoneMode(mode: PhoneMode): void {
  if (layoutModeState.compact) layoutModeState.mode = mode
}

/** Opened from the home screen (an installed app), not in a browser tab. */
function isInstalledApp(): boolean {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  )
}

/** On a phone: the start screen on every visit but a browser's first, which plays the demo song. */
export function openPhoneHomeAtStart(firstVisit: boolean): void {
  if (layoutModeState.compact && (!firstVisit || isInstalledApp())) layoutModeState.home = 'start'
}

export function setCompactEditing(editing: boolean): void {
  setPhoneMode(editing ? 'edit' : 'play')
}

/** Follows the viewport width; returns a function that stops following. */
export function watchViewportLayout(): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return () => {}
  }
  const query = window.matchMedia(COMPACT_QUERY)
  const tabletQuery = window.matchMedia(TABLET_QUERY)
  const apply = () => {
    const compact = isCompactViewport(query.matches)
    layoutModeState.tablet = !compact && tabletQuery.matches
    setCompactLayout(compact)
  }
  apply()
  query.addEventListener('change', apply)
  tabletQuery.addEventListener('change', apply)
  return () => {
    query.removeEventListener('change', apply)
    tabletQuery.removeEventListener('change', apply)
  }
}
