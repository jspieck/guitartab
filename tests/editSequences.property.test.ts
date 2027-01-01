// @vitest-environment happy-dom
import fc from 'fast-check'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { toRaw } from 'vue'
import type { MeasureMetaInfo } from '../src/types/song'

/**
 * Random edit sequences through the real key dispatcher (audit Big win 35), with a few commands
 * that have no key (bars, time signatures, voices, 5- and 6-tuplets) and two start songs, one
 * loaded with triplets and a note tied over two bar lines, each with an empty bass and drum
 * track to switch to: fast-check presses
 * a few dozen keys at a time (frets, moves, note lengths, dots, tuplets, rests, ties, inserting
 * and deleting beats, selecting, transposing, cut/copy/paste, undo/redo). After every key the
 * song invariants and the editor state must hold; at the end, undoing everything must give
 * back the starting song exactly, and redoing everything the end state. A failure is shrunk to
 * the shortest key sequence that shows it and prints its seed.
 */

vi.mock('../src/utils/frameTasks', () => ({
  default: { mutate: (fn: () => void) => fn(), measure: (fn: () => void) => fn() },
}))
vi.mock('../src/services/audio/audioGraph', () =>
  import('./helpers/legacyMocks').then((m) => m.audioGraphModule),
)
vi.mock('../src/services/audio/samplePlayer', () => ({ samplePlayer: { playFret: () => null } }))
vi.mock('../src/services/playback', () => {
  const stub = {
    togglePlayback: vi.fn(),
    setPlayPosition: vi.fn(),
    adaptToLoopChange: vi.fn(),
    jumpToPosition: vi.fn(),
    followTrackChange: vi.fn(),
    stop: vi.fn(),
    resetPosition: vi.fn(),
    playPosition: { block: 0, positionInBlock: 0 },
  }
  return { default: stub, playback: stub }
})
vi.mock('../src/services/midi/liveInput', () =>
  import('./helpers/legacyMocks').then((m) => m.liveInputModule),
)

type SongType = (typeof import('../src/stores/song'))['default']
let Song: SongType
let keyDown: (event: KeyboardEvent) => void

interface Key {
  key: string
  init?: KeyboardEventInit
  /** A command without a key (toolbar, menu, sequencer), run instead of pressing one. */
  run?: () => Promise<void>
}

const structure = () => import('../src/services/editor/measureStructureCommands')
const cursorNow = async () => (await import('../src/stores/selectionState')).selectionState.cursor

const sections = () => import('../src/services/arranger/sectionCommands')
const editBar = async (blockId: number, change: (meta: MeasureMetaInfo) => void) => {
  const { recordBarEdit } = await import('../src/services/editor/editCommands')
  recordBarEdit('Bar setting', { trackId: 0, blockIds: [blockId] }, () => change(Song.measureMeta[blockId]))
}
/** Runs a section command on the cursor's section. */
const onSection = (
  key: string,
  run: (commands: Awaited<ReturnType<typeof sections>>, first: number, end: number) => unknown,
): Key => ({
  key: `<${key}>`,
  run: async () => {
    const commands = await sections()
    const section = commands.sectionOfBar((await cursorNow()).blockId)
    if (section != null && Song.numMeasures < 40) await run(commands, section.startBlock, section.endBlock)
  },
})

/** Sections (Big win 53) and the bar settings that have to come along with moved bars. */
type ChordLineModule = typeof import('../src/services/arranger/chordLineCommands')
const chordLine = (): Promise<ChordLineModule> => import('../src/services/arranger/chordLineCommands')

const SECTION_COMMANDS: Key[] = [
  {
    key: '<section here>',
    run: async () => (await sections()).splitSection((await cursorNow()).blockId, 'X'),
  },
  onSection('duplicate section', (c, first) => c.duplicateSection(first)),
  onSection('copy section to the start', (c, first) => c.duplicateSection(first, 0)),
  onSection('section earlier', (c, first) => c.moveSectionBy(first, -1)),
  onSection('section later', (c, first) => c.moveSectionBy(first, 1)),
  onSection('section to the end', (c, first) => c.moveSection(first, Song.numMeasures)),
  onSection('longer section', (c, first, end) => c.resizeSection(first, end - first + 1)),
  onSection('shorter section', (c, first, end) => c.resizeSection(first, end - first - 1)),
  onSection('delete section', (c, first) => c.deleteSection(first)),
  onSection('insert section', (c, first) => c.insertSection(first, 'New', 2)),
  onSection('copy bars', (c, first, end) => c.copyBars(first, end)),
  {
    key: '<move one bar>',
    run: async () => {
      const { blockId } = await cursorNow()
      ;(await sections()).moveBars(blockId, blockId + 1, Math.max(0, blockId - 1))
    },
  },
  {
    key: '<paste bars>',
    run: async () => {
      if (Song.numMeasures < 40) (await sections()).pasteBarsBefore((await cursorNow()).blockId)
    },
  },
  {
    key: '<paste over bars>',
    run: async () => (await sections()).pasteBarsOver((await cursorNow()).blockId),
  },
  onSection('repeat section', (_, first, end) => {
    void editBar(first, (meta) => (meta.repeatOpen = true))
    void editBar(end - 1, (meta) => (meta.repeatClose = 1))
  }),
  {
    key: '<ending>',
    run: async () => editBar((await cursorNow()).blockId, (meta) => (meta.repeatAlternative = 1)),
  },
  { key: '<tempo>', run: async () => editBar((await cursorNow()).blockId, (meta) => (meta.bpm = 130)) },
  onSection('mute section', async (_, first, end) => {
    const { muteBars, mutedIn } = await import('../src/services/arranger/sectionMutes')
    muteBars(Song.currentTrackId, first, end, mutedIn(Song.currentTrackId, first, end) === false, 'it')
  }),
  onSection('chord', async (_, first) => (await chordLine()).writeChord(first * 64 + 16, 'Am')),
  onSection('chord with its length', async (_, first, end) =>
    (await chordLine()).writeChord(first * 64, 'F#m7', { end: end * 64 - 32 }),
  ),
  ...(
    [
      ['longer chord', (c, { start, end }) => c.setChordEnd(start, end + 16)],
      ['shorter chord', (c, { start, end }) => c.setChordEnd(start, end - 16)],
      ['delete chord', (c, { start }) => c.deleteChord(start)],
    ] as [string, (c: ChordLineModule, span: { start: number; end: number }) => void][]
  ).map(([name, run]) => ({
    key: `<${name}>`,
    run: async () => {
      const { chordSpans } = await import('../src/utils/chordLine')
      const spans = chordSpans(toRaw(Song.measureMeta))
      const span = spans[(await cursorNow()).blockId % Math.max(1, spans.length)]
      if (span) run(await chordLine(), span)
    },
  })),
  { key: '<fill chord line>', run: async () => void (await chordLine()).fillChordLine() },
  {
    key: '<clef>',
    run: async () => {
      const { recordTrackEdit } = await import('../src/services/editor/songSettingsCommands')
      const { setClefFrom } = await import('../src/utils/clefs')
      const { blockId } = await cursorNow()
      recordTrackEdit('Clef', 0, () => setClefFrom(Song.tracks[0], blockId, 'bass'))
    },
  },
]

const COMMANDS: Key[] = [
  { key: '<add bar>', run: async () => (await structure()).addBlock() },
  { key: '<remove bar>', run: async () => (await structure()).removeBlock() },
  { key: '<insert bar>', run: async () => (await structure()).insertBars((await cursorNow()).blockId, 1) },
  ...[5, 6].map((count) => ({
    key: `<tuplet ${count}>`,
    run: async () => {
      ;(await import('../src/services/editor/rhythmCommands')).setTupletAtCursor(count)
    },
  })),
  ...[0, 1].map((voice) => ({
    key: `<voice ${voice + 1}>`,
    run: async () =>
      (await import('../src/services/editor/trackLoading')).switchTrack(Song.currentTrackId, voice),
  })),
  ...['guitar', 'bass', 'drums'].map((name, trackId) => ({
    key: `<${name}>`,
    run: async () => (await import('../src/services/editor/trackLoading')).switchTrack(trackId, 0),
  })),
  {
    key: '<double dot>',
    run: async () => {
      const { noteLengthSpecialSelect } = await import('../src/services/editor/durationModifierCommands')
      noteLengthSpecialSelect('doubleDotted', 3, null)
    },
  },
  ...[
    [3, 4],
    [4, 4],
    [7, 8],
  ].map(([numerator, denominator]) => ({
    key: `<${numerator}/${denominator}>`,
    run: async () => {
      const { recordBarEdit } = await import('../src/services/editor/editCommands')
      const { fitBarsToTimeSignature } = await import('../src/services/editor/timeSignatureCommands')
      const { blockId } = await cursorNow()
      const blockIds = Song.measureMeta.map((_, id) => id).slice(blockId)
      recordBarEdit('Time signature', { trackId: 0, blockIds, allTracks: true }, () => {
        // as the dialog does: the new signature counts up to the next change
        for (let id = blockId; id < Song.measureMeta.length; id += 1) {
          if (id !== blockId && Song.measureMeta[id].timeMeterPresent) break
          Object.assign(Song.measureMeta[id], { numerator, denominator })
        }
        Song.measureMeta[blockId].timeMeterPresent = true
        return fitBarsToTimeSignature(blockId)
      })
    },
  })),
]

const ctrl = (key: string, shiftKey = false): Key => ({ key, init: { ctrlKey: true, shiftKey } })
const KEYS: Key[] = [
  ...'0123579'.split('').map((key) => ({ key })),
  { key: 'ArrowLeft' },
  { key: 'ArrowRight' },
  { key: 'ArrowRight' },
  { key: 'ArrowUp' },
  { key: 'ArrowDown' },
  { key: 'ArrowLeft', init: { shiftKey: true } },
  { key: 'ArrowRight', init: { shiftKey: true } },
  { key: 'Escape' },
  ...'whqest'.split('').map((key) => ({ key })),
  { key: '.' },
  { key: '3', init: { altKey: true } },
  { key: 'r' },
  { key: 'l' },
  { key: 'Insert' },
  { key: 'Delete', init: { ctrlKey: true } },
  { key: 'Delete' },
  ctrl('a'),
  ctrl('ArrowUp'),
  ctrl('ArrowDown'),
  ctrl('ArrowUp', true),
  ctrl('c'),
  ctrl('x'),
  ctrl('v'),
  ctrl('v', true),
  ctrl('z'),
  ctrl('y'),
  ...COMMANDS,
  ...SECTION_COMMANDS,
]

/** Sections and what makes moving them hard: ties over bar lines, repeats, time signatures. */
const SECTION_KEYS: Key[] = [
  ...SECTION_COMMANDS,
  ...['5', 'l', 'r', 'w', 'ArrowLeft', 'ArrowRight', 'ArrowRight', 'ArrowRight'].map((key) => ({ key })),
  { key: 'ArrowRight', init: { shiftKey: true } },
  ctrl('z'),
  ctrl('y'),
  ctrl('v', true),
  ...COMMANDS,
]

/** Only what changes lengths: short notes, dots and tuplets on top of each other. */
const LENGTH_KEYS: Key[] = [
  ...['5', 'r', 'Delete', 'ArrowLeft', 'ArrowRight', 'ArrowRight'].map((key) => ({ key })),
  ...'whqestzest'.split('').map((key) => ({ key })),
  ...'...'.split('').map((key) => ({ key })),
  { key: '3', init: { altKey: true } },
  ...COMMANDS.filter(({ key }) => key.startsWith('<tuplet')),
  ...new Array<Key>(4).fill(COMMANDS.find(({ key }) => key === '<double dot>')!),
]

function beat(duration: string, frets: Record<number, number> = {}) {
  const made = Song.defaultMeasure()
  made.duration = duration as never
  made.notes = new Array(6).fill(null)
  for (const [string, fret] of Object.entries(frets))
    made.notes[Number(string)] = { ...Song.defaultNote(), fret }
  return made
}

/** Objects with sorted keys: undo restores the same data, not always in the same key order. */
const sortedKeys = (_key: string, value: unknown) =>
  value != null && typeof value === 'object' && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)))
    : value

/** The song data that edits change, holes of sparse note arrays included. */
function fingerprint(): string {
  const raw = toRaw(Song.measures)
  return JSON.stringify(
    {
      meta: toRaw(Song.measureMeta),
      tracks: toRaw(Song.tracks).map(({ drumMap, numStrings, strings, clefs }) => ({
        clefs,
        drumMap,
        numStrings,
        strings,
      })),
      bars: raw.map((bars) =>
        bars.map((voices) =>
          voices.map((beats) =>
            beats.map((b) => ({ ...b, notes: Array.from(b.notes, (note) => note ?? 0) })),
          ),
        ),
      ),
    },
    sortedKeys,
  )
}

// Fret entry joins two quick digits (1, 7 → 17) by time: a test clock keeps runs reproducible.
let clock = 0

async function press({ key, init, run }: Key): Promise<void> {
  clock += 100
  if (run) {
    await run()
    await vi.dynamicImportSettled()
    return
  }
  const code = /^[a-z]$/i.test(key) ? `Key${key.toUpperCase()}` : /^[0-9]$/.test(key) ? `Digit${key}` : key
  keyDown(new KeyboardEvent('keydown', { key, code, cancelable: true, ...init }))
  await vi.dynamicImportSettled()
}

const describeKey = ({ key, init }: Key) =>
  `${init?.ctrlKey ? 'Ctrl+' : ''}${init?.altKey ? 'Alt+' : ''}${init?.shiftKey ? 'Shift+' : ''}${key}`

beforeEach(async () => {
  vi.spyOn(Date, 'now').mockImplementation(() => clock)
  Song = (await import('../src/stores/song')).default
  keyDown = (await import('../src/services/editor/keyboardDispatch')).handleKeyDown
})

/** Fills the four bars with loaded triplets and a note that rings on over two bar lines. */
function tupletsAndTies(): void {
  const triplet = (fret: number) =>
    [0, 1, 2].map((i) => Object.assign(beat('e', { 0: fret + i }), { tuplet: 3 }))
  const ringing = (blockId: number, beatId: number, duration: string) => {
    const made = beat(duration, { 1: 5 })
    Object.assign(made.notes[1]!, { tied: true, tiedTo: { blockId, beatId } })
    return made
  }
  Song.measures[0][0][0] = [...triplet(1), beat('q', { 0: 9 }), ...triplet(4), beat('q', { 1: 5 })]
  Song.measures[0][1][0] = [ringing(0, 7, 'w')]
  Song.measures[0][2][0] = [ringing(0, 7, 'q'), beat('qr'), beat('h', { 2: 7 })]
  Song.measures[0][3][0] = [beat('hr'), ...triplet(7), beat('q', { 5: 12 })]
}

async function setUpSong(loaded: boolean) {
  const selection = (await import('../src/stores/selectionState')).selectionState
  const range = await import('../src/services/editor/rangeSelection')
  const bus = (await import('../src/utils/typedEventBus')).typedEventBus
  const { undoHistory } = await import('../src/services/editor/editCommands')
  const { noteInputState } = await import('../src/stores/noteInputState')
  Song.initEmptySong()
  Song.numMeasures = 4
  Song.measures[0].length = 4
  Song.measureMeta.length = 4
  Song.measures[0][0][0] = [
    beat('q', { 0: 3 }),
    beat('q', { 0: 5 }),
    beat('qr'),
    beat('e', { 2: 2 }),
    beat('e'),
  ]
  Song.measures[0][1][0] = [beat('h', { 2: 7, 3: 7 }), beat('hr')]
  Song.measures[0][2][0] = [beat('wr')]
  Song.measures[0][3][0] = [beat('q.', { 5: 12 }), beat('e', { 4: 0 }), beat('h', { 1: 1 })]
  Song.measures[0][3][0][0].duration = 'q'
  Song.measures[0][3][0][0].dotted = true
  // Voice 2 is an empty bar's rest.
  for (const voices of Song.measures[0]) voices[1] = [beat('wr')]
  if (loaded) tupletsAndTies()
  clock += 60_000
  // Module state the keys change: reset it so every run (and a replayed seed) starts the same.
  Object.assign(noteInputState, { noteLength: 'e', tuplet: '3' })
  Object.assign((await import('../src/stores/tupletState')).tupletState, {
    groups: [],
    nextId: 0,
    fillId: 0,
    fillRemaining: 0,
  })
  if (loaded) (await import('../src/services/editor/trackLoading')).loadSongIntoEditor(0)
  const { createNewTrack } = await structure()
  createNewTrack(1, { name: 'Bass', channel: 33, numStrings: 4, strings: [28, 33, 38, 43] })
  createNewTrack(2, { name: 'Drums', channel: 0, numStrings: 6, strings: [0, 0, 0, 0, 0, 0] })
  undoHistory.clear()
  range.clearRange()
  Song.currentTrackId = 0
  Song.currentVoiceId = 0
  ;(await import('../src/stores/sequencerState')).setSequencerIndicator(0, 0)
  bus.off?.('navigation.setClickedPos')
  bus.on('navigation.setClickedPos', (pos) => Object.assign(selection.cursor, pos))
  // The clipboard is module state: start every run with the same content (bar 2's rest).
  Object.assign(selection.cursor, { trackId: 0, voiceId: 0, blockId: 2, beatId: 0, string: 0 })
  ;(await import('../src/services/editor/clipboard')).copyRange()
  ;(await sections()).copyBars(2, 3)
  Object.assign(selection.cursor, { trackId: 0, voiceId: 0, blockId: 0, beatId: 0, string: 0 })
  selection.hasExplicitSelection = true
  return undoHistory
}

// More runs for a bug hunt: GT_PROPERTY_RUNS=2000 npx vitest run tests/editSequences.property.test.ts
const RUNS = Number(process.env.GT_PROPERTY_RUNS ?? 60)
// Replay a failure: GT_PROPERTY_SEED=<seed> GT_PROPERTY_PATH=<path> (both printed with it).
const REPLAY = process.env.GT_PROPERTY_SEED
  ? { seed: Number(process.env.GT_PROPERTY_SEED), path: process.env.GT_PROPERTY_PATH }
  : {}

describe('random edit sequences (property)', () => {
  it.each([
    ['any edits', KEYS],
    ['note lengths, dots and tuplets', LENGTH_KEYS],
    ['sections', SECTION_KEYS],
  ])(
    '%s keep the song consistent, and undo/redo everything restores both ends exactly',
    async (_name, keySet) => {
      const { takeSongInvariantFailures } = await import('../src/services/editor/songInvariantCheck')
      const { songInvariantProblems } = await import('../src/utils/songInvariants')
      const { editorStateProblems } = await import('../src/services/editor/editorStateCheck')
      await fc.assert(
        fc.asyncProperty(
          fc.array(fc.constantFrom(...keySet), { minLength: 1, maxLength: 30 }),
          fc.boolean(),
          async (keys, loaded) => {
            const undo = await setUpSong(loaded)
            takeSongInvariantFailures()
            const start = fingerprint()
            expect(songInvariantProblems(toRaw(Song) as never)).toEqual([])
            const pressed: string[] = []
            for (const key of keys) {
              await press(key)
              pressed.push(describeKey(key))
              const broken = takeSongInvariantFailures()
              expect(broken.join('\n'), `after ${pressed.join(' ')}`).toBe('')
              expect(editorStateProblems().join('\n'), `after ${pressed.join(' ')}`).toBe('')
            }
            // Redo what an Undo key left pending, so the history ends at the newest state.
            while (undo.canRedo()) undo.redo()
            const end = fingerprint()
            while (undo.canUndo()) undo.undo()
            expect(fingerprint(), `undo all after ${pressed.join(' ')}`).toBe(start)
            while (undo.canRedo()) undo.redo()
            expect(fingerprint(), `redo all after ${pressed.join(' ')}`).toBe(end)
            expect(takeSongInvariantFailures()).toEqual([])
          },
        ),
        { numRuns: RUNS, ...REPLAY },
      )
    },
    RUNS * 1000,
  )
})
