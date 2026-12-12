// @vitest-environment happy-dom
import fc from 'fast-check'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { toRaw } from 'vue'

/**
 * Random edit sequences through the real key dispatcher (audit Big win 35): fast-check presses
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
}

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

async function press({ key, init }: Key): Promise<void> {
  clock += 100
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

async function setUpSong() {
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
  undoHistory.clear()
  range.clearRange()
  clock += 60_000
  // Module state the keys change: reset it so every run (and a replayed seed) starts the same.
  Object.assign(noteInputState, { noteLength: 'e', tuplet: '3' })
  Object.assign((await import('../src/stores/tupletState')).tupletState, {
    groups: [],
    nextId: 0,
    fillId: 0,
    fillRemaining: 0,
  })
  bus.off?.('navigation.setClickedPos')
  bus.on('navigation.setClickedPos', (pos) => Object.assign(selection.cursor, pos))
  // The clipboard is module state: start every run with the same content (bar 2's rest).
  Object.assign(selection.cursor, { trackId: 0, voiceId: 0, blockId: 2, beatId: 0, string: 0 })
  ;(await import('../src/services/editor/clipboard')).copyRange()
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
  it(
    'keep the song consistent, and undo/redo everything restores both ends exactly',
    async () => {
      const { takeSongInvariantFailures } = await import('../src/services/editor/songInvariantCheck')
      const { songInvariantProblems } = await import('../src/utils/songInvariants')
      const { editorStateProblems } = await import('../src/services/editor/editorStateCheck')
      await fc.assert(
        fc.asyncProperty(
          fc.array(fc.constantFrom(...KEYS), { minLength: 1, maxLength: 30 }),
          async (keys) => {
            const undo = await setUpSong()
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
