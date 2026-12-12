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
import { songInvariantProblems } from '../src/utils/songInvariants'
import { undoHistory } from '../src/services/editor/editCommands'
import { buildDemoArrangement } from '../src/data/demoArrangement'
import { loadBuiltSong } from '../src/services/songImport'
import {
  addEasyVersion,
  moveToPosition,
  previewRetune,
  retuneTrack,
  songChordNames,
  transposeSong,
} from '../src/services/arrange/arrangeCommands'
import Duration from '../src/utils/duration'
import type { Note, Track } from '../src/types/song'

const GUITAR = 0
const LEAD = 1
const DRUMS = 3

const snapshot = () =>
  JSON.stringify({
    measures: toRaw(Song.measures),
    tracks: toRaw(Song.tracks),
    meta: toRaw(Song.measureMeta),
    chords: toRaw(Song.chordsMap).map((map) => [...map.keys()]),
  })
const invariants = () =>
  songInvariantProblems({
    measures: toRaw(Song.measures),
    measureMeta: toRaw(Song.measureMeta),
    tracks: toRaw(Song.tracks),
  })

const NODES: Record<number, number> = { 12: 12, 7: 19, 19: 19, 5: 24, 24: 24, 4: 28, 9: 28, 16: 28 }
/** What a note sounds: a natural harmonic its node's interval above the open string. */
const sounding = (note: Note, track: Track) =>
  track.strings[note.string] +
  track.capo +
  (note.artificialStyle === 'N.H.' && NODES[note.fret] != null ? NODES[note.fret] : note.fret)

/** Sounding pitches per beat of a track (all voices), as the listener hears them. */
function pitches(trackId: number): string[] {
  const track = toRaw(Song.tracks[trackId])
  return toRaw(Song.measures[trackId]).flatMap((voices) =>
    voices.flatMap((beats) =>
      beats.map((beat) =>
        (beat.notes ?? [])
          .flatMap((note) => (note != null ? [sounding(note, track)] : []))
          .sort((a, b) => a - b)
          .join(','),
      ),
    ),
  )
}

function frets(trackId: number, voiceId = 0): number[] {
  return toRaw(Song.measures[trackId]).flatMap((voices) =>
    voices[voiceId].flatMap((beat) =>
      (beat.notes ?? []).flatMap((note) => (note != null ? [note.fret] : [])),
    ),
  )
}

beforeEach(() => {
  loadBuiltSong(buildDemoArrangement())
  undoHistory.clear()
})

describe('another tuning, same pitches', () => {
  it('re-frets the track for drop D, as one undo step', () => {
    const before = snapshot()
    const sound = pitches(GUITAR)
    const preview = previewRetune(GUITAR, { tuning: [38, 45, 50, 55, 59, 64], capo: 0 })
    const result = retuneTrack(GUITAR, { tuning: [38, 45, 50, 55, 59, 64], capo: 0 })!
    expect(result.moved).toBeGreaterThan(0)
    expect(result.moved).toBe(preview.moved)
    expect(result.dropped).toBe(0)
    expect(Song.tracks[GUITAR].capo).toBe(0)
    expect(Song.tracks[GUITAR].strings[0]).toBe(38)
    expect(pitches(GUITAR)).toEqual(sound)
    expect(invariants()).toEqual([])

    undoHistory.undo()
    expect(snapshot()).toBe(before)
    undoHistory.redo()
    expect(pitches(GUITAR)).toEqual(sound)
    expect(Song.tracks[GUITAR].capo).toBe(0)
  })

  it('leaves out a doubled note, not the bass, when a chord no longer fits', () => {
    // With drop D and a capo on 2 the top string starts at F#4: the F barre's six notes
    // (F2 C3 F3 A3 C4 F4) need five strings below it. One C goes, the low F stays.
    const fBarre = () => pitches(GUITAR)[toRaw(Song.measures[GUITAR]).slice(0, 5).flat().flat().length]
    const before = fBarre().split(',').map(Number)
    expect(before).toEqual([41, 48, 53, 57, 60, 65])
    const result = retuneTrack(GUITAR, { tuning: [38, 45, 50, 55, 59, 64], capo: 2 })!
    expect(result.dropped).toBeGreaterThan(0)
    expect(fBarre().split(',').map(Number)).toEqual([41, 53, 57, 60, 65])
    expect(invariants()).toEqual([])
  })

  it('moves natural harmonics to a node with the same pitch, or frets them', () => {
    const harmonics = () =>
      toRaw(Song.measures[LEAD])
        .flat(2)
        .flatMap((beat) => beat.notes.filter((note) => note?.artificialStyle === 'N.H.'))
    const before = harmonics().length
    expect(before).toBeGreaterThan(0)
    const sound = pitches(LEAD)
    // Drop D: the low E string's 12th-fret harmonic (E3) has no node left on any string.
    const result = retuneTrack(LEAD, { tuning: [38, 45, 50, 55, 59, 64], capo: 0 })!
    expect(pitches(LEAD)).toEqual(sound)
    expect(result.harmonics).toBe(before - harmonics().length)
    // A capo on 2: E harmonics move to the nodes of the strings above it, or get fretted.
    const result2 = retuneTrack(LEAD, { tuning: [40, 45, 50, 55, 59, 64], capo: 2 })!
    expect(pitches(LEAD)).toEqual(sound)
    expect(result2.dropped).toBe(0)
    expect(invariants()).toEqual([])
  })

  it('keeps the shapes a half step down by moving every fret up one', () => {
    // Natural harmonics have no node for their pitch in Eb tuning (they are fretted elsewhere);
    // every other note keeps its string, one fret higher. Notes are moved in place.
    const plain = toRaw(Song.measures[LEAD])
      .flat(2)
      .flatMap((beat) =>
        beat.notes.filter((note): note is Note => note != null && note.artificialStyle !== 'N.H.'),
      )
    const shape = plain.map((note) => `${note.string}:${note.fret + 1}`)
    retuneTrack(LEAD, { tuning: [39, 44, 49, 54, 58, 63], capo: 0 })
    expect(plain.map((note) => `${note.string}:${note.fret}`)).toEqual(shape)
    expect(invariants()).toEqual([])
  })

  it('goes to seven strings and back without losing a note', () => {
    const sound = pitches(GUITAR)
    retuneTrack(GUITAR, { tuning: [35, 40, 45, 50, 55, 59, 64], capo: 0 })
    expect(Song.tracks[GUITAR].numStrings).toBe(7)
    expect(pitches(GUITAR)).toEqual(sound)
    retuneTrack(GUITAR, { tuning: [40, 45, 50, 55, 59, 64], capo: 0 })
    expect(pitches(GUITAR)).toEqual(sound)
    expect(invariants()).toEqual([])
  })

  it('leaves drum tracks alone', () => {
    expect(retuneTrack(DRUMS, { tuning: [38, 45, 50, 55, 59, 64], capo: 0 })).toBeNull()
  })
})

describe('same sound, other position', () => {
  it('moves the lead part up the neck around the fret asked for', () => {
    const sound = pitches(LEAD)
    const result = moveToPosition(LEAD, 'track', 7)!
    expect(result.moved).toBeGreaterThan(0)
    // The natural harmonics stay harmonics.
    expect(result.harmonics).toBe(0)
    expect(pitches(LEAD)).toEqual(sound)
    const fretted = frets(LEAD).filter((fret) => fret > 0)
    const inBox = fretted.filter((fret) => fret >= 6 && fret <= 11)
    expect(inBox.length / fretted.length).toBeGreaterThan(0.8)
    expect(invariants()).toEqual([])
    undoHistory.undo()
    expect(pitches(LEAD)).toEqual(sound)
  })
})

describe('easy version', () => {
  it('adds a simpler track in eighths with at most two notes a beat, and undoes it', () => {
    const before = snapshot()
    const tracks = Song.tracks.length
    const id = addEasyVersion(GUITAR, { grid: 8, keep: 'bass-and-top' })!
    expect(id).toBe(tracks)
    expect(Song.tracks[id].name).toBe('Acoustic Guitar (easy)')
    expect(Song.currentTrackId).toBe(id)
    const beats = toRaw(Song.measures[id]).flatMap((voices) => voices[0])
    expect(beats.every((beat) => Duration.getDurationOfNote(beat, false) >= 4)).toBe(true)
    expect(beats.every((beat) => beat.notes.filter((note) => note != null).length <= 2)).toBe(true)
    expect(beats.some((beat) => beat.notes.some((note) => note != null))).toBe(true)
    expect(beats.some((beat) => beat.chord != null)).toBe(true)
    // Mostly the first frets.
    const fretted = frets(id).filter((fret) => fret > 0)
    expect(Math.max(...fretted)).toBeLessThanOrEqual(7)
    expect(invariants()).toEqual([])

    undoHistory.undo()
    expect(Song.tracks.length).toBe(tracks)
    expect(snapshot()).toBe(before)
  })
})

describe('the song in another key', () => {
  it('moves every pitched part, the chord names and the key, as one undo step', () => {
    const before = snapshot()
    const sounds = [0, 1, 2].map((trackId) =>
      pitches(trackId).map((beat) => beat.split(',').filter(Boolean).map(Number)),
    )
    const chords = songChordNames()
    expect(chords.length).toBeGreaterThan(0)
    const drums = pitches(DRUMS)
    transposeSong({ semitones: 2 })
    ;[0, 1, 2].forEach((trackId, i) => {
      expect(pitches(trackId)).toEqual(
        sounds[i].map((beat) =>
          beat
            .map((pitch) => pitch + 2)
            .sort((a, b) => a - b)
            .join(','),
        ),
      )
    })
    expect(pitches(DRUMS)).toEqual(drums)
    expect(songChordNames()[0]).not.toBe(chords[0])
    expect(Song.chordsMap[GUITAR].has(songChordNames()[0])).toBe(true)
    expect(invariants()).toEqual([])
    undoHistory.undo()
    expect(snapshot()).toBe(before)
  })

  it('keeps the guitar frets with a capo two frets higher', () => {
    const shape = frets(GUITAR)
    const diagrams = toRaw(Song.measures[GUITAR]).flatMap((voices) =>
      voices[0].flatMap((beat) => (beat.chord ? [beat.chord.frets.join()] : [])),
    )
    transposeSong({ semitones: 2, capos: { [GUITAR]: Song.tracks[GUITAR].capo + 2 } })
    expect(frets(GUITAR)).toEqual(shape)
    expect(Song.tracks[GUITAR].capo).toBe(2)
    const after = toRaw(Song.measures[GUITAR]).flatMap((voices) =>
      voices[0].flatMap((beat) => (beat.chord ? [beat.chord.frets.join()] : [])),
    )
    expect(after).toEqual(diagrams)
    expect(invariants()).toEqual([])
  })
})
