// @vitest-environment happy-dom
import { toRaw } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import Song from '../src/stores/song'
import { songState } from '../src/stores/songState'
import { notificationState } from '../src/stores/notificationState'
import { buildDemoArrangement } from '../src/data/demoArrangement'
import { loadBuiltSong, loadGtBytes } from '../src/services/songImport'
import { undoHistory } from '../src/services/editor/editCommands'
import { addBlock, insertBars, removeBlock } from '../src/services/editor/measureStructureCommands'
import { chordAtBeat } from '../src/services/harmonyContext'
import { songChordProgression } from '../src/services/jam/jamCommands'
import { songChordNames, transposeSong } from '../src/services/arrange/arrangeCommands'
import { addBassLine, songChordBars } from '../src/services/writing/bassLine'
import { addSongForm, moveSection } from '../src/services/arranger/sectionCommands'
import { dominantChords } from '../src/services/arranger/formChords'
import { SONG_FORMS } from '../src/services/arranger/songForms'
import {
  chordPitches,
  clearChordLine,
  deleteChord,
  fillChordLine,
  setChordEnd,
  trackWithChordNames,
  writeChord,
  writeChordsToTrack,
} from '../src/services/arranger/chordLineCommands'
import { chordSpans } from '../src/utils/chordLine'
import { compressGtContent, serializeSongContent } from '../src/utils/gtSerialization'
import { parseChordName } from '../src/utils/musicTheory'

/** The chord line's commands and who reads it (Big win 53). */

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

const line = () =>
  chordSpans(toRaw(songState).measureMeta)
    .map(({ name, start }) => `${name}@${start / 64}`)
    .join(' ')

beforeEach(() => {
  loadBuiltSong(buildDemoArrangement())
  undoHistory.clear()
  Song.currentTrackId = 0
  Song.currentVoiceId = 0
})

describe('editing the chord line', () => {
  it('fills it from the chord names on a track, as one undo step that restores exactly', () => {
    const before = serializeSongContent()
    expect(Song.measureMeta.some((meta) => meta.chords)).toBe(false)
    expect(trackWithChordNames()).toBe(0)
    expect(fillChordLine()).toBe(true)
    expect(line()).toMatch(/^Am@0 Fmaj7@1 C@2 G@3 Am@4 /)
    undoHistory.undo()
    expect(serializeSongContent()).toBe(before)
    undoHistory.redo()
    expect(line()).toMatch(/^Am@0 Fmaj7@1 C@2 G@3 Am@4 /)
  })

  it('tries on the same place are one undo step', () => {
    const first = writeChord(64, 'Am')
    const second = writeChord(64, 'F', { instead: first })
    writeChord(64, 'Dm7', { instead: second })
    expect(line()).toBe('Dm7@1')
    undoHistory.undo()
    expect(line()).toBe('')
    expect(undoHistory.peek()).toBeNull()
  })

  it('writes, resizes, deletes and clears', () => {
    writeChord(0, 'Am')
    writeChord(128, 'F')
    setChordEnd(0, 96)
    expect(line()).toBe('Am@0 F@1.5')
    deleteChord(96)
    expect(line()).toBe('Am@0')
    clearChordLine()
    expect(Song.measureMeta.every((meta) => !('chords' in meta))).toBe(true)
    undoHistory.undo()
    expect(line()).toBe('Am@0')
  })

  it('survives saving and loading', () => {
    writeChord(0, 'Am7')
    writeChord(96, 'D/F#')
    const bytes = compressGtContent(serializeSongContent())
    loadBuiltSong(buildDemoArrangement())
    expect(line()).toBe('')
    loadGtBytes(bytes)
    expect(line()).toBe('Am7@0 D/F#@1.5')
  })

  it('goes along with its bars: inserted, added, removed, moved', () => {
    writeChord(64, 'F')
    writeChord(128, 'G')
    insertBars(1, 2)
    expect(line()).toBe('F@3 G@4')
    addBlock()
    removeBlock()
    expect(line()).toBe('F@3 G@4')
    undoHistory.undo()
    undoHistory.undo()
    undoHistory.undo()
    expect(line()).toBe('F@1 G@2')
    // the riff (bars 5–9) to the start: the chords there stay silent, F and G come later
    moveSection(4, 0)
    expect(line()).toBe('G@0 N.C.@5 F@6 G@7')
  })

  it('a blues form brings its chords', () => {
    addSongForm(
      SONG_FORMS.find(({ id }) => id === 'blues')!,
      (degrees) => dominantChords(degrees, 0),
    )
    expect(chordSpans(Song.measureMeta).map(({ name }) => name)).toEqual(
      'C7 F7 C7 C7 F7 F7 C7 C7 G7 F7 C7 G7'.split(' '),
    )
  })

  it('writes the names above a track, where its beats have room', async () => {
    const lead = 1
    writeChord(0, 'Am7')
    writeChord(64, 'Bb')
    writeChord(64 * 3, 'N.C.')
    await writeChordsToTrack(lead)
    const named = Song.measures[lead].flatMap((voices, bar) =>
      voices[0].flatMap((beat) => (beat.chord ? [`${beat.chord.name}@${bar}`] : [])),
    )
    expect(named).toEqual(['Am7@0', 'Bb@1', 'N.C.@3'])
    expect(Song.chordsMap[lead].has('Bb')).toBe(true)
    expect(notificationState.text).toContain('The chords are written above')
    undoHistory.undo()
    expect(Song.measures[lead].flat(2).some((beat) => beat.chord)).toBe(false)
  })
})

describe('who reads the chord line', () => {
  it('the chord at a beat: the line first, then the names on the tracks', () => {
    expect(chordAtBeat(0, 0, 0)?.name).toBe('Am')
    writeChord(64, 'Ebmaj7')
    writeChord(128, 'N.C.')
    // before the line's first chord the tracks still count
    expect(chordAtBeat(0, 0, 0)?.name).toBe('Am')
    expect(chordAtBeat(1, 0, 0)?.chord?.name).toBe('Ebmaj7')
    expect(chordAtBeat(2, 0, 0)?.chord).toBeNull()
  })

  it('the bass line, the jam and the capo helper', () => {
    writeChord(0, 'Dm')
    writeChord(96, 'G7')
    expect(songChordBars()[1].changes.map(({ at, chord }) => `${chord?.name}@${at}`)).toEqual([
      'Dm@0',
      'G7@32',
    ])
    expect(songChordProgression()).toMatch(/^\| Dm \| G7 \| G7 \|/)
    expect(songChordNames()).toEqual(['Dm', 'G7'])
    expect(addBassLine('roots').error).toBeUndefined()
  })

  it('transposing the song moves it', () => {
    writeChord(0, 'Am')
    writeChord(64, 'D/F#')
    writeChord(128, 'N.C.')
    transposeSong({ semitones: 2 })
    expect(line()).toBe('Bm@0 E/G#@1 N.C.@2')
    undoHistory.undo()
    expect(line()).toBe('Am@0 D/F#@1 N.C.@2')
  })
})

it('a chord is heard with its bass below its tones, in the guitar’s range', () => {
  for (const name of ['C', 'E', 'Eb', 'D/F#', 'G13', 'Bm7b5', 'A5']) {
    const pitches = chordPitches(parseChordName(name)!)
    expect(pitches[0]).toBeLessThan(52)
    expect(Math.max(...pitches)).toBeLessThanOrEqual(76)
    expect(new Set(pitches).size).toBe(pitches.length)
  }
  expect(chordPitches(parseChordName('E')!)).toEqual([40, 52, 56, 59])
})
