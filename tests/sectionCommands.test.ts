// @vitest-environment happy-dom
import { toRaw } from 'vue'
import { describe, expect, it, vi } from 'vitest'
import Song from '../src/stores/song'
import { selectionState } from '../src/stores/selectionState'
import { playbackLoopState } from '../src/stores/playbackLoopState'
import { notificationState } from '../src/stores/notificationState'
import { sectionPracticeState } from '../src/stores/sectionPracticeState'
import { recordingLink } from '../src/stores/recordingState'
import { undoHistory } from '../src/services/editor/editCommands'
import {
  addBlock,
  createNewTrack,
  insertBars,
  removeBlock,
} from '../src/services/editor/measureStructureCommands'
import { loadSongIntoEditor } from '../src/services/editor/trackLoading'
import { clearRange } from '../src/services/editor/rangeSelection'
import { loopBars } from '../src/services/sectionLoops'
import { songInvariantProblems } from '../src/utils/songInvariants'
import { muteBars, mutedIn } from '../src/services/arranger/sectionMutes'
import { SONG_FORMS } from '../src/services/arranger/songForms'
import {
  addSongForm,
  copyBars,
  currentSections,
  deleteSection,
  duplicateSection,
  insertSection,
  moveSection,
  moveSectionBy,
  pasteBarsBefore,
  pasteBarsOver,
  renameSection,
  resizeSection,
} from '../src/services/arranger/sectionCommands'

/** Section commands (Big win 53): every track, the cursor, the loop and the practice data follow. */

vi.mock('../src/utils/frameTasks', () => ({
  default: { mutate: (fn: () => void) => fn(), measure: (fn: () => void) => fn() },
}))
vi.mock('../src/services/audio/audioGraph', () =>
  import('./helpers/legacyMocks').then((m) => m.audioGraphModule),
)
vi.mock('../src/services/playback', () => import('./helpers/legacyMocks').then((m) => m.playbackModule))
vi.mock('../src/services/midi/liveInput', () =>
  import('./helpers/legacyMocks').then((m) => m.liveInputModule),
)
vi.mock('../src/services/userNotifications', () => ({ showUserMessage: vi.fn(), showUserError: vi.fn() }))

const names = () =>
  currentSections().map(({ text, endBlock, startBlock }) => `${text}${endBlock - startBlock}`)
const problems = () => songInvariantProblems(toRaw(Song) as never)

/** Two tracks; each bar is one whole note whose fret is the bar's number. */
function load(sections: string): void {
  Song.initEmptySong()
  const parts = sections.split(' ').map((part) => /^(\D+)(\d+)$/.exec(part)!)
  const count = parts.reduce((sum, [, , bars]) => sum + Number(bars), 0)
  Song.numMeasures = count
  const whole = (fret: number) => {
    const beat = Song.defaultMeasure()
    beat.duration = 'w'
    beat.notes = [{ ...Song.defaultNote(), fret }]
    return beat
  }
  Song.measureMeta.splice(
    0,
    Infinity,
    ...Array.from({ length: count }, (_, i) => ({
      ...Song.defaultMeasureMeta(),
      ...(i === 0 ? { bpm: 90, timeMeterPresent: true } : {}),
    })),
  )
  Song.measures[0] = Array.from({ length: count }, (_, i) => [
    [whole(i)],
    [{ ...whole(0), duration: 'wr', notes: [] }],
  ])
  let bar = 0
  for (const [, text, bars] of parts) {
    if (text !== '-') Song.measureMeta[bar].marker = { text, color: { red: 255, green: 0, blue: 0 } }
    bar += Number(bars)
  }
  loadSongIntoEditor(0)
  createNewTrack(1, { name: 'Bass', channel: 33, numStrings: 4, strings: [28, 33, 38, 43] })
  Song.measures[1].forEach((voices, i) => (voices[0] = [whole(i)]))
  undoHistory.clear()
  clearRange()
  sectionPracticeState.rates = {}
  recordingLink.current = null
  notificationState.text = ''
  Object.assign(selectionState.cursor, { trackId: 0, voiceId: 0, blockId: 0, beatId: 0, string: 0 })
}
const frets = (trackId = 0) =>
  Song.measures[trackId].map(([[beat]]) => beat.notes?.[0]?.fret ?? '-').join(' ')

describe('a track muted in a section', () => {
  const muted = () => Song.tracks.map((track) => track.mutedBars?.join(' ') ?? '')

  it('is one undo step and goes along with the section and its copies', () => {
    load('A2 B1 C2')
    muteBars(1, 0, 2, true, 'A')
    expect(muted()).toEqual(['', '0 1'])
    expect(mutedIn(1, 0, 2)).toBe(true)
    expect(mutedIn(1, 1, 3)).toBe('mixed')
    moveSection(0, 5)
    expect(names()).toEqual(['B1', 'C2', 'A2'])
    expect(muted()).toEqual(['', '3 4'])
    duplicateSection(3)
    expect(muted()).toEqual(['', '3 4 5 6'])
    deleteSection(0)
    expect(muted()).toEqual(['', '2 3 4 5'])
    for (let i = 0; i < 3; i += 1) undoHistory.undo()
    expect(muted()).toEqual(['', '0 1'])
    undoHistory.undo()
    expect(muted()).toEqual(['', ''])
    expect('mutedBars' in Song.tracks[1]).toBe(false)
  })

  it('stays muted when it gets longer; new sections and bars elsewhere are not', () => {
    load('A2 B1')
    muteBars(0, 0, 2, true, 'A')
    resizeSection(0, 4)
    expect(muted()[0]).toBe('0 1 2 3')
    insertSection(4, 'New', 2)
    expect(muted()[0]).toBe('0 1 2 3')
    insertBars(2, 1)
    insertBars(0, 1)
    expect(muted()[0]).toBe('1 2 3 4 5')
    for (let i = 0; i < 4; i += 1) undoHistory.undo()
    expect(muted()[0]).toBe('0 1')
  })

  it('the last bar takes its mute along when it is removed', () => {
    load('A2 B1')
    muteBars(1, 2, 3, true, 'B')
    removeBlock()
    addBlock()
    expect(muted()[1]).toBe('')
    undoHistory.undo()
    undoHistory.undo()
    expect(muted()[1]).toBe('2')
  })
})

describe('section commands', () => {
  it('work on every track', () => {
    load('A2 B1 C2')
    moveSection(3, 0)
    expect(names()).toEqual(['C2', 'A2', 'B1'])
    expect(frets(0)).toBe('3 4 0 1 2')
    expect(frets(1)).toBe('3 4 0 1 2')
    duplicateSection(4, 0)
    expect(names()).toEqual(['B1', 'C2', 'A2', 'B1'])
    expect(frets(1)).toBe('2 3 4 0 1 2')
  })

  it('swap a section with its neighbours and say where it went', () => {
    load('A2 B1 C2')
    expect(moveSectionBy(2, 1)).toBe(4)
    expect(names()).toEqual(['A2', 'C2', 'B1'])
    expect(moveSectionBy(4, 1)).toBeNull()
    expect(moveSectionBy(4, -1)).toBe(2)
    expect(names()).toEqual(['A2', 'B1', 'C2'])
  })

  it('treat the bars before the first marker as a section', () => {
    load('-2 B2')
    expect(moveSection(0, 4)).toBe(true)
    expect(names()).toEqual(['B2', 'Intro2'])
    undoHistory.undo()
    expect(names()).toEqual(['2', 'B2'])
  })

  it('insert, rename and resize, each as one undo step', () => {
    load('A2 B2')
    insertSection(2, 'Break', 3)
    expect(names()).toEqual(['A2', 'Break3', 'B2'])
    expect(frets()).toBe('0 1 - - - 2 3')
    renameSection(2, 'Solo')
    resizeSection(2, 1)
    resizeSection(0, 3)
    expect(names()).toEqual(['A3', 'Solo1', 'B2'])
    for (let i = 0; i < 4; i += 1) undoHistory.undo()
    expect(undoHistory.canUndo()).toBe(false)
    expect(names()).toEqual(['A2', 'B2'])
  })

  it('a longer section takes its repeat along', () => {
    load('A2 B2')
    Object.assign(Song.measureMeta[0], { repeatOpen: true })
    Song.measureMeta[1].repeatClose = 1
    resizeSection(0, 3)
    expect(Song.measureMeta.map((meta) => meta.repeatClose ?? 0)).toEqual([0, 0, 1, 0, 0])
  })

  it('deleting the only section leaves one empty bar', () => {
    load('A2')
    deleteSection(0)
    expect(frets()).toBe('-')
    expect(Song.measureMeta[0].bpm).toBe(90)
    undoHistory.undo()
    expect(frets()).toBe('0 1')
  })

  it('cursor, loop and practice speeds follow their bars, and undo brings them back', () => {
    load('A2 B2 C2')
    loopBars(2, 3)
    selectionState.cursor.blockId = 3
    sectionPracticeState.rates = { 2: 0.7 }
    moveSection(2, 6)
    expect(selectionState.cursor.blockId).toBe(5)
    expect([playbackLoopState.active, playbackLoopState.startBlock, playbackLoopState.endBlock]).toEqual([
      true,
      4,
      5,
    ])
    expect(sectionPracticeState.rates).toEqual({ 4: 0.7 })
    undoHistory.undo()
    expect(selectionState.cursor.blockId).toBe(3)
    expect([playbackLoopState.startBlock, playbackLoopState.endBlock]).toEqual([2, 3])
    expect(sectionPracticeState.rates).toEqual({ 2: 0.7 })
    // a loop over two sections that no longer stand together ends
    loopBars(0, 3)
    moveSection(2, 6)
    expect(playbackLoopState.active).toBe(false)
  })

  it('says when a linked recording no longer fits', () => {
    load('A2 B2')
    recordingLink.current = { name: 'take.wav', anchors: [[0, 1]] } as never
    moveSection(0, 4)
    expect(notificationState.text).toContain('recording')
    expect(recordingLink.current!.anchors).toEqual([[0, 1]])
  })

  it('a track added since gets its bars in the right place when undoing', () => {
    load('A2 B2')
    moveSection(0, 4)
    createNewTrack(2, { name: 'Guitar 2', channel: 25, numStrings: 6, strings: [40, 45, 50, 55, 59, 64] })
    Song.measures[2][0][0][0].text = 'on B'
    undoHistory.undo()
    expect(Song.measures[2]).toHaveLength(4)
    expect(Song.measures[2][2][0][0].text).toBe('on B')
  })

  it('a deleted track leaves the history of the others alone', () => {
    load('A2 B2')
    moveSection(0, 4)
    Song.tracks.splice(0, 1)
    Song.measures.splice(0, 1)
    Song.measureMoveHelper.splice(0, 1)
    undoHistory.adaptToTrackRemove(0)
    undoHistory.undo()
    expect(frets(0)).toBe('0 1 2 3')
  })
})

describe('copying bars of several tracks', () => {
  it('inserts a snapshot on every track', () => {
    load('A2 B2')
    copyBars(0, 2)
    Song.measures[0][0][0][0].notes[0]!.fret = 9
    pasteBarsBefore(4)
    expect(frets(0)).toBe('9 1 2 3 0 1')
    expect(frets(1)).toBe('0 1 2 3 0 1')
    expect(names()).toEqual(['A2', 'B2', 'A2'])
  })

  it('pastes over the copied tracks only', () => {
    load('A2 B2')
    copyBars(0, 2, [1])
    pasteBarsOver(2)
    expect(frets(0)).toBe('0 1 2 3')
    expect(frets(1)).toBe('0 1 0 1')
    undoHistory.undo()
    expect(frets(1)).toBe('0 1 2 3')
  })

  it('refuses to paste over bars of another length', () => {
    load('A2 B2')
    copyBars(0, 1)
    Object.assign(Song.measureMeta[2], { numerator: 3 })
    expect(pasteBarsOver(2)).toBe(false)
    expect(notificationState.kind).toBe('error')
  })
})

describe('song forms', () => {
  it('replace the bars of an empty song and go behind one with notes', () => {
    load('A1')
    addSongForm(SONG_FORMS[1])
    expect(names()).toEqual(['A1', 'A8', 'A8', 'B8', 'A8'])
    Song.initEmptySong()
    loadSongIntoEditor(0)
    addSongForm(SONG_FORMS[2], (degrees) => degrees.map((degree) => `<${degree}>`))
    expect(names()).toEqual(['Blues12'])
    expect(Song.measureMeta[0].bpm).toBe(90)
    expect(Song.measureMeta[4].chords).toEqual([{ tick: 0, name: '<IV7>' }])
    expect(problems()).toEqual([])
  })
})
