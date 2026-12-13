import { beforeEach, describe, expect, it, vi } from 'vitest'
import { toRaw } from 'vue'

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
import Song from '../src/stores/song'
import { undoHistory } from '../src/services/editor/editCommands'
import { clearRange, extendRange, startRange } from '../src/services/editor/rangeSelection'
import { buildDemoArrangement } from '../src/data/demoArrangement'
import { loadBuiltSong } from '../src/services/songImport'
import { harmonize, type HarmonizeOptions } from '../src/services/writing/harmonize'
import { addBassLine, chordTrack, songChordBars } from '../src/services/writing/bassLine'
import { chordAtBeat } from '../src/services/harmonyContext'
import { harmonyPitch, parseChordName } from '../src/utils/musicTheory'
import { songInvariantProblems } from '../src/utils/songInvariants'
import Duration from '../src/utils/duration'
import type { Beat, Note, Track } from '../src/types/song'

const GUITAR = 0
const LEAD = 1
const C_MAJOR = { tonic: 0, minor: false }

const snapshot = () => JSON.stringify({ measures: toRaw(Song.measures), tracks: toRaw(Song.tracks) })
const invariants = () =>
  songInvariantProblems({
    measures: toRaw(Song.measures),
    measureMeta: toRaw(Song.measureMeta),
    tracks: toRaw(Song.tracks),
  })
const pitchOf = (note: Note, track: Track) => track.strings[note.string] + track.capo + note.fret
const notesOf = (beat: Beat) => (beat.notes ?? []).filter((note): note is Note => note != null)
const ticksOf = (beats: Beat[]) =>
  beats.reduce((sum, beat) => sum + Duration.getDurationOfNote(beat, false), 0)

function options(more: Partial<HarmonizeOptions> = {}): HarmonizeOptions {
  return {
    trackId: LEAD,
    scope: 'track',
    interval: 'third',
    direction: 1,
    key: C_MAJOR,
    target: 'voice',
    ...more,
  }
}

beforeEach(() => {
  loadBuiltSong(buildDemoArrangement())
  undoHistory.clear()
  clearRange()
  Song.currentTrackId = 0
  Song.currentVoiceId = 0
})

describe('harmonize', () => {
  it('writes a third above every melody note into voice 2, as one undo step', () => {
    const before = snapshot()
    const result = harmonize(options())
    expect(result.error).toBeUndefined()
    expect(result.notes).toBeGreaterThan(10)
    const track = toRaw(Song.tracks[LEAD])
    let checked = 0
    toRaw(Song.measures[LEAD]).forEach((voices) => {
      // same rhythm as the melody
      expect(voices[1].map((beat) => beat.duration.replace(/r$/, ''))).toEqual(
        voices[0].map((beat) => beat.duration.replace(/r$/, '')),
      )
      voices[0].forEach((beat, beatId) => {
        const melody = notesOf(beat).filter((note) => !note.dead)
        const harmony = notesOf(voices[1][beatId])
        if (melody.length === 0 || harmony.length === 0) return
        const top = Math.max(...melody.map((note) => pitchOf(note, track)))
        expect(pitchOf(harmony[0], track)).toBe(harmonyPitch(top, 'third', 1, C_MAJOR))
        // never on a string the melody is using
        expect(melody.map((note) => note.string)).not.toContain(harmony[0].string)
        checked += 1
      })
    })
    expect(checked).toBe(result.notes)
    expect(invariants()).toEqual([])
    undoHistory.undo()
    expect(snapshot()).toBe(before)
  })

  it('harmonizes only the selected beats', () => {
    Song.currentTrackId = LEAD
    startRange(LEAD, 2, 0, 0)
    extendRange(LEAD, 3, 0, 1)
    const result = harmonize(options({ scope: 'selection', interval: 'sixth', direction: -1 }))
    expect(result.error).toBeUndefined()
    const bars = toRaw(Song.measures[LEAD])
    const written = bars.map((voices) => voices[1].filter((beat) => notesOf(beat).length > 0).length)
    expect(written.slice(0, 2).every((count) => count === 0)).toBe(true)
    expect(written[2]).toBeGreaterThan(0)
    expect(written[3]).toBeLessThanOrEqual(2)
    expect(written.slice(4).every((count) => count === 0)).toBe(true)
  })

  it('refuses to overwrite a voice that has notes', () => {
    harmonize(options())
    const again = harmonize(options())
    expect(again.error).toMatch(/Voice 2 already has notes/)
  })

  it('writes octaves to a new track that undo removes', () => {
    const tracks = Song.tracks.length
    const result = harmonize(options({ interval: 'octave', direction: -1, target: 'track' }))
    expect(result.error).toBeUndefined()
    expect(Song.tracks.length).toBe(tracks + 1)
    expect(Song.tracks[result.trackId].name).toBe('Lead Guitar (harmony)')
    const bars = toRaw(Song.measures[result.trackId])
    expect(bars.length).toBe(Song.numMeasures)
    bars.forEach((voices, blockId) =>
      expect(ticksOf(voices[0])).toBeCloseTo(Duration.getDurationOfBar(Song.measureMeta[blockId]), 5),
    )
    expect(invariants()).toEqual([])
    undoHistory.undo()
    expect(Song.tracks.length).toBe(tracks)
  })

  it('has nothing to do on a drum track', () => {
    expect(harmonize(options({ trackId: 3 })).error).toMatch(/Drum/)
  })
})

describe('bass line from chords', () => {
  it('reads the chord changes of the track with chord names', () => {
    expect(chordTrack()).toBe(GUITAR)
    const bars = songChordBars(GUITAR)
    expect(bars).toHaveLength(Song.numMeasures)
    expect(bars[0].changes[0]).toMatchObject({ at: 0 })
    // a bar without a chord name of its own keeps the chord before
    bars.slice(1).forEach((bar) => expect(bar.changes.length).toBeGreaterThan(0))
  })

  it('adds a bass track whose roots are the chords, as one undo step', () => {
    const tracks = Song.tracks.length
    const result = addBassLine('roots')
    expect(result.error).toBeUndefined()
    expect(result.trackId).toBe(tracks)
    const bass = toRaw(Song.tracks[result.trackId])
    expect(bass.numStrings).toBe(4)
    const chordBars = songChordBars(GUITAR)
    toRaw(Song.measures[result.trackId]).forEach((voices, blockId) => {
      expect(ticksOf(voices[0])).toBeCloseTo(Duration.getDurationOfBar(Song.measureMeta[blockId]), 5)
      const first = notesOf(voices[0][0])[0]
      const chord = chordBars[blockId].changes[0]?.chord
      if (chord == null) return
      expect(first).toBeDefined()
      expect(((pitchOf(first, bass) % 12) + 12) % 12).toBe(chord.bass)
    })
    expect(invariants()).toEqual([])
    undoHistory.undo()
    expect(Song.tracks.length).toBe(tracks)
  })

  it('walks with a note on every beat', () => {
    const result = addBassLine('walking')
    const beats = toRaw(Song.measures[result.trackId])[0][0]
    expect(beats.map((beat) => beat.duration)).toEqual(['q', 'q', 'q', 'q'])
    expect(invariants()).toEqual([])
  })

  it('needs chord names', () => {
    for (const bars of toRaw(Song.measures))
      for (const voices of bars) for (const beat of voices.flat()) delete beat.chord
    expect(addBassLine('roots').error).toMatch(/no chord names/)
  })
})

describe('the chord at a beat', () => {
  it('is the last chord name at or before it, from any track', () => {
    Song.currentTrackId = LEAD
    const found = chordAtBeat(0, 0, 0)
    expect(found?.trackId).toBe(GUITAR)
    expect(found?.chord?.name).toBe(parseChordName(found!.name)?.name)
  })
})
