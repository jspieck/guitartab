import { reactive, watch } from 'vue'

/**
 * User settings, reactive, persisted to localStorage (`guitartab_<key>`).
 * Read and write it anywhere; Vue code that reads it updates by itself.
 */
export interface AppSettings {
  /** Follows the system's setting until the user chooses a theme. */
  darkMode: boolean
  vexFlowIsActive: boolean
  currentZoom: number
  pageMode: boolean
  masterVolume: number
  scrollingEnabled: boolean
  sequencerTrackColor: boolean
  /** Sequencer rows show pan, reverb, chorus and the Amp/EQ/Comp inserts as extra columns. */
  sequencerShowEffects: boolean
  /** Height of the sequencer's rows area in px (dragged at its top edge). */
  sequencerHeight: number
  /** Phone note pad: enter frets on the fretboard instead of the number grid. */
  touchFretboard: boolean
  /** Tab: a tied note shows its fret in parentheses (Guitar Pro style) instead of only the tie arc. */
  tiedNotesInParentheses: boolean
  /**
   * Tab rhythm: stems hang from the notes' digits (voice 1 stems up when the bar has a second
   * voice) instead of standing in the band below the strings.
   */
  tabRhythmOnStems: boolean
  /** Runs of empty bars are drawn as one bar with a multi-bar rest (view only). */
  multiBarRests: boolean
  /** Score view: the chosen tracks stacked per system (`services/editor/scoreLayout.ts`). */
  scoreView: boolean
  /** Score view: room between the staves of a system and between systems. */
  scoreSpacing: ScoreSpacing
  /**
   * Errors nothing else caught are sent to the backend (Big win 47; only in builds that have one,
   * `services/backend/errorReports.ts`). Switched off in About.
   */
  errorReports: boolean
  /** Usage totals (Big win 36, `services/backend/usage.ts`; only in builds that count). Switched off in About. */
  usageCounts: boolean
  /** Playback with a player's small differences in timing and loudness (`playback/humanFeel.ts`). */
  humanFeel: boolean
  /** Runtime only, not persisted. */
  songPlaying: boolean
}

export type ScoreSpacing = 'compact' | 'normal' | 'roomy'

type PersistedSettingKey = Exclude<keyof AppSettings, 'songPlaying'>

/** Seven 30 px rows: the master and six tracks; more tracks scroll. */
export const DEFAULT_SEQUENCER_HEIGHT = 210

function systemPrefersDark(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches
}

const DEFAULTS: AppSettings = {
  darkMode: systemPrefersDark(),
  vexFlowIsActive: false,
  currentZoom: 1.0,
  pageMode: true,
  masterVolume: 0.8,
  scrollingEnabled: true,
  sequencerTrackColor: false,
  sequencerShowEffects: false,
  sequencerHeight: DEFAULT_SEQUENCER_HEIGHT,
  touchFretboard: false,
  tiedNotesInParentheses: false,
  tabRhythmOnStems: false,
  multiBarRests: false,
  scoreView: false,
  scoreSpacing: 'normal',
  errorReports: true,
  usageCounts: true,
  humanFeel: true,
  songPlaying: false,
}

const PERSISTED_KEYS: PersistedSettingKey[] = [
  'darkMode',
  'vexFlowIsActive',
  'currentZoom',
  'pageMode',
  'masterVolume',
  'scrollingEnabled',
  'sequencerTrackColor',
  'sequencerShowEffects',
  'sequencerHeight',
  'touchFretboard',
  'tiedNotesInParentheses',
  'tabRhythmOnStems',
  'multiBarRests',
  'scoreView',
  'scoreSpacing',
  'errorReports',
  'usageCounts',
  'humanFeel',
]

/** Comparing note positions (in whole notes) with floating-point sums. */
export const EPSILON = 0.001
/** Height of one annotation lane above the tab, in px. */
export const OVERBAR_ROW_HEIGHT = 25

const STORAGE_PREFIX = 'guitartab_'

function readPersisted<K extends PersistedSettingKey>(key: K): AppSettings[K] {
  try {
    const stored = localStorage.getItem(`${STORAGE_PREFIX}${key}`)
    return stored === null ? DEFAULTS[key] : (JSON.parse(stored) as AppSettings[K])
  } catch {
    return DEFAULTS[key]
  }
}

function writePersisted<K extends PersistedSettingKey>(key: K, value: AppSettings[K]): void {
  try {
    localStorage.setItem(`${STORAGE_PREFIX}${key}`, JSON.stringify(value))
  } catch {
    // ignore quota / private mode failures
  }
}

function loadSettings(): AppSettings {
  const settings = { ...DEFAULTS }
  for (const key of PERSISTED_KEYS) {
    Object.assign(settings, { [key]: readPersisted(key) })
  }
  return settings
}

export const settingsState = reactive<AppSettings>(loadSettings())

for (const key of PERSISTED_KEYS) {
  // Synchronous, so a write is stored even if the page closes right after.
  watch(
    () => settingsState[key],
    (value) => writePersisted(key, value),
    { flush: 'sync' },
  )
}

export default settingsState
