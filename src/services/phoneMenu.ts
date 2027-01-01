import type { IconName } from '../assets/icons/icons'
import Settings from '../stores/settingsState'
import { layoutModeState, setCompactLayout } from '../stores/layoutModeState'
import { openPhoneSheet } from '../stores/phoneShellState'
import { hasBackend } from './backend/backendUrl'
import { DIALOGS, openDialog } from './dialogs/dialogs'
import { toolbarAction } from './editor/toolbarActions'

/**
 * Entries of the phone's song sheet (⋯) as data, by section, and where a phone reaches the
 * toolbar actions that have no entry there. `tests/phoneMenu.test.ts` fails when a new toolbar
 * action is reachable nowhere on a phone; then give it an entry or a line in
 * `DESKTOP_ONLY_ACTIONS`.
 */
export interface PhoneMenuEntry {
  /** Element id. */
  id: string
  label: string
  icon: IconName
  /** The toolbar action it runs, if it is one. */
  action?: string
  run: () => void
  /** A switch: whether it is on. The sheet stays open. */
  on?: () => boolean
  /** Left out when this is false. */
  shown?: () => boolean
}

export type PhoneMenuSection = 'open' | 'share' | 'more' | 'song' | 'view' | 'help'

const fromAction = (id: string, action: string, label: string, icon: IconName): PhoneMenuEntry => ({
  id,
  label,
  icon,
  action,
  run: () => toolbarAction(action).run(),
})

export const PHONE_MENU_ENTRIES: Readonly<Record<PhoneMenuSection, readonly PhoneMenuEntry[]>> = {
  open: [
    { id: 'compactHome', label: 'Home', icon: 'home', run: () => (layoutModeState.home = 'menu') },
    fromAction('compactNewSong', 'newSong', 'New song', 'add'),
    fromAction('compactOpenFile', 'openFile', 'File', 'open'),
    fromAction('compactExamples', 'exampleSongs', 'Examples', 'songs'),
    fromAction('compactJam', 'jam', 'Jam tracks', 'guitar'),
    fromAction('compactRecoverDrafts', 'recoverDrafts', 'Drafts', 'history'),
    { ...fromAction('compactLibrary', 'library', 'My library', 'cloud'), shown: hasBackend },
  ],
  share: [
    { id: 'compactSaveAs', label: 'Save as', icon: 'save', run: () => openPhoneSheet('save') },
    fromAction('compactExportPdf', 'createPDF', 'PDF', 'document'),
    fromAction('compactVideo', 'exportVideo', 'Video', 'video-export'),
    fromAction('compactSongLink', 'copySongLink', 'Copy link', 'link'),
  ],
  // Under the file formats of the Save as sheet.
  more: [
    fromAction('compactAudio', 'exportAudio', 'Audio (.wav, .ogg)', 'audio-export'),
    fromAction('compactPrint', 'printTab', 'Print', 'print'),
  ],
  song: [
    fromAction('compactSongInfo', 'info', 'Title, artist, info', 'info'),
    fromAction('compactSongSheet', 'songSheet', 'Chords and lyrics', 'lyrics'),
    {
      id: 'compactChordLine',
      label: 'Chord line',
      icon: 'slash-beat',
      run: () => void openDialog(DIALOGS.CHORD_LINE),
    },
    fromAction('compactChordLibrary', 'chordManagerButton', 'Chord library', 'chords'),
    fromAction('compactGrooves', 'grooves', 'Drum grooves', 'metronome'),
  ],
  view: [
    { ...fromAction('compactTheme', 'themeToggle', 'Dark theme', 'moon'), on: () => Settings.darkMode },
    {
      id: 'compactSheetView',
      label: 'Notation and score view',
      icon: 'score',
      run: () => void openDialog(DIALOGS.SHEET_VIEW),
    },
    {
      id: 'compactDesktopLayout',
      label: 'Desktop layout',
      icon: 'fullscreen',
      run: () => setCompactLayout(false),
    },
  ],
  help: [
    fromAction('compactGettingStarted', 'gettingStarted', 'Getting started', 'help'),
    fromAction('compactWhatsNew', 'whatsNew', "What's new", 'document'),
    fromAction('compactAbout', 'about', 'About, credits, legal', 'info'),
  ],
}

/**
 * Toolbar actions a phone has as another control: the CSS selector of that control, and where
 * it is. The phone e2e (`e2e/phone-menu.mobile.spec.ts`) checks that each one exists.
 */
export type PhoneControlPlace = 'play' | 'edit' | 'practice' | 'songSheet' | 'sheetView'

export const PHONE_CONTROLS: Readonly<Record<string, { at: PhoneControlPlace; selector: string }>> = {
  play: { at: 'play', selector: '#compactPlay' },
  oneMeasureBack: { at: 'play', selector: '#compactBarBack' },
  oneMeasureForward: { at: 'play', selector: '#compactBarForward' },
  undoButton: { at: 'edit', selector: '#compactBar [aria-label="Undo"]' },
  redoButton: { at: 'edit', selector: '#compactBar [aria-label="Redo"]' },
  // The practice dock under the tab: a fretboard, or a keyboard (its own switch).
  guitarEyeToggle: { at: 'practice', selector: '#compactDockToggle' },
  pianoEyeToggle: { at: 'practice', selector: '#compactDockToggle' },
  tunerButton: { at: 'practice', selector: '#compactTuner' },
  zoomIn: { at: 'songSheet', selector: '#compactZoomIn' },
  zoomOut: { at: 'songSheet', selector: '#compactZoomOut' },
  notationToggle: { at: 'sheetView', selector: '#notationMode-both' },
  tiedParenthesesToggle: { at: 'sheetView', selector: '#viewOption-tiedParenthesesToggle' },
  rhythmStemsToggle: { at: 'sheetView', selector: '#viewOption-rhythmStemsToggle' },
  multiRestToggle: { at: 'sheetView', selector: '#viewOption-multiRestToggle' },
}

/** Toolbar actions a phone doesn't offer, each with the reason. */
export const DESKTOP_ONLY_ACTIONS: Readonly<Record<string, string>> = {
  recordButton: 'recording from a MIDI keyboard; iOS browsers have no Web MIDI',
  stopButton: 'Play pauses and the neck goes back; the transport has no room for a second one',
  fullscreen: 'the phone sheet always fills the width',
  shortcutsHelpButton: 'keyboard shortcuts need a keyboard',
}
