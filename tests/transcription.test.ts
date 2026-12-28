import { describe, expect, it } from 'vitest'
import {
  extractNotes,
  frameTime,
  KEPT_FRAMES,
  KEYS,
  LOWEST_KEY,
  type HeardNote,
} from '../src/services/transcription/noteExtraction'
import {
  guessTempo,
  quartersAt,
  steadyBarLines,
  tappedBarLines,
  writtenTempo,
} from '../src/services/transcription/beatMap'
import { placeParts, songFromParts } from '../src/services/transcription/notesToSong'

const FOUR = { numerator: 4, denominator: 4 }
const GUITAR = { name: 'Guitar', program: 25, tuning: [40, 45, 50, 55, 59, 64], frets: 22, planned: true }

/** Notes given as [quarter, pitch], played at `bpm` from `offset` seconds; heard as very short. */
function played(list: [number, number][], bpm: number, offset = 0): HeardNote[] {
  return list.map(([quarter, pitch]) => {
    const start = offset + (quarter * 60) / bpm
    return { start, end: start + 0.12, pitch, level: 0.8 }
  })
}

const eighths = (count: number): [number, number][] =>
  Array.from({ length: count }, (_, i) => [i / 2, 52 + (i % 5)])

describe('notes from the model output', () => {
  const FRAMES = 200
  function activations(notes: { pitch: number; from: number; to: number; level: number }[]) {
    const frames = new Float32Array(FRAMES * KEYS)
    const onsets = new Float32Array(FRAMES * KEYS)
    for (const { pitch, from, to, level } of notes) {
      for (let frame = from; frame < to; frame += 1) frames[frame * KEYS + pitch - LOWEST_KEY] = level
      onsets[from * KEYS + pitch - LOWEST_KEY] = 0.9
    }
    return { frames, onsets }
  }
  const range = { lowest: 40, highest: 86, onset: 0.6 }

  it('finds a note where its key starts and stops sounding', () => {
    const [note, ...others] = extractNotes(activations([{ pitch: 60, from: 20, to: 60, level: 0.8 }]), range)
    expect(others).toEqual([])
    expect(note).toMatchObject({ pitch: 60, start: frameTime(20), end: frameTime(60) })
    expect(note.level).toBeCloseTo(0.8)
  })

  it('splits a repeated note', () => {
    const notes = extractNotes(
      activations([
        { pitch: 60, from: 20, to: 60, level: 0.8 },
        { pitch: 60, from: 60, to: 100, level: 0.8 },
      ]),
      range,
    )
    expect(notes.map((note) => note.start)).toEqual([frameTime(20), frameTime(60)])
  })

  it('drops quiet overtones but keeps an octave played as loud', () => {
    const octave = (level: number) =>
      extractNotes(
        activations([
          { pitch: 45, from: 20, to: 80, level: 0.9 },
          { pitch: 57, from: 20, to: 80, level },
        ]),
        range,
      ).map((note) => note.pitch)
    expect(octave(0.5)).toEqual([45])
    expect(octave(0.85)).toEqual([45, 57])
  })

  it('leaves out clicks and notes the instrument has not got', () => {
    const notes = extractNotes(
      activations([
        { pitch: 60, from: 20, to: 25, level: 0.9 },
        { pitch: 35, from: 40, to: 90, level: 0.9 },
      ]),
      range,
    )
    expect(notes).toEqual([])
  })

  it('keeps time across the windows the model is fed', () => {
    const step = frameTime(KEPT_FRAMES + 1) - frameTime(KEPT_FRAMES)
    // Windows are a little closer than their frames add up to.
    expect(frameTime(KEPT_FRAMES) - frameTime(KEPT_FRAMES - 1)).toBeGreaterThan(0)
    expect(frameTime(KEPT_FRAMES) - frameTime(KEPT_FRAMES - 1)).toBeLessThan(step)
  })
})

describe('the beat', () => {
  it('finds a steady tempo, and the one near a typed tempo', () => {
    const notes = played(eighths(64), 97, 0.4)
    expect(guessTempo(notes)).toBeCloseTo(97, 0)
    expect(guessTempo(notes, 48)).toBeCloseTo(48.5, 0)
    expect(guessTempo([])).toBeNull()
  })

  it('puts bar 1 on the chosen note and gives earlier notes a bar before it', () => {
    // A pickup quarter, then bar 1.
    const notes = played(
      [
        [0, 52],
        [1, 45],
        [2, 52],
        [3, 57],
        [4, 52],
        [5, 45],
      ],
      120,
      1,
    )
    const lines = steadyBarLines({ bpm: 120, firstBar: notes[1].start }, FOUR, notes)
    expect(lines).toHaveLength(4)
    ;[-0.5, 1.5, 3.5, 5.5].forEach((line, i) => expect(lines[i]).toBeCloseTo(line, 1))
  })

  it('follows taps through a slowing tempo and corrects tapping early', () => {
    // Quarters that get 1 % longer each.
    const times = [0.5]
    for (let i = 0; i < 24; i += 1) times.push(times[i] + 0.5 * 1.01 ** i)
    const notes = times.map((start, i) => ({ start, end: start + 0.2, pitch: 50 + (i % 3), level: 0.8 }))
    const lines = tappedBarLines(
      times.map((time) => time - 0.03),
      FOUR,
      notes,
    )!
    times.forEach((time, i) => expect(quartersAt(lines, FOUR, time)).toBeCloseTo(i, 0.9))
    expect(tappedBarLines(times.slice(0, 4), FOUR, notes)).toBeNull()
  })

  it('goes on at the last tempo after the last tap', () => {
    const notes = played(eighths(64), 120)
    const taps = Array.from({ length: 9 }, (_, i) => i * 0.5)
    const lines = tappedBarLines(taps, FOUR, notes)!
    expect(lines).toHaveLength(9)
    expect(lines[8]).toBeCloseTo(16, 1)
    expect(writtenTempo(lines, FOUR)).toBe(120)
  })

  it('counts 6/8 in dotted quarters', () => {
    const sixEight = { numerator: 6, denominator: 8 }
    const notes = played(eighths(24), 90)
    const taps = Array.from({ length: 8 }, (_, i) => i)
    expect(writtenTempo(tappedBarLines(taps, sixEight, notes)!, sixEight)).toBe(90)
  })
})

describe('the song', () => {
  const lines = [0, 2, 4, 6]

  it('puts uneven playing on 16ths and holds notes until the next', () => {
    const notes = played(
      [
        [0.03, 52],
        [0.98, 53],
        [1.27, 55],
        [2.02, 57],
      ],
      120,
    )
    const placed = placeParts([notes], lines, FOUR)[0]
    expect(placed.map((chord) => chord.start / 480)).toEqual([0, 1, 1.25, 2])
    expect(placed.slice(0, 3).map((chord) => chord.end / 480)).toEqual([1, 1.25, 2])
  })

  it('writes triplets where they are played', () => {
    const triplets = Array.from({ length: 12 }, (_, i): [number, number] => [i / 3 + (i % 2) * 0.02, 52 + i])
    const placed = placeParts([played(triplets, 120)], lines, FOUR)[0]
    expect(placed.map((chord) => chord.start)).toEqual(Array.from({ length: 12 }, (_, i) => i * 160))
  })

  it('takes a strum as one chord and keeps a long silence', () => {
    const notes = [40, 47, 52].map((pitch, i) => ({ start: i * 0.015, end: 0.4, pitch, level: 0.8 }))
    const placed = placeParts([[...notes, ...played([[6, 52]], 120)]], lines, FOUR)[0]
    expect(placed[0].notes.map((note) => note.pitch)).toEqual([40, 47, 52])
    expect(placed[0].end / 480).toBe(1)
  })

  it('makes a one-track song in one voice with every pitch where it was played', () => {
    const list: [number, number][] = [
      [0, 40],
      [1, 52],
      [1.5, 55],
      [2, 59],
      [4, 45],
      [5, 57],
      [6, 60],
      [7, 64],
    ]
    const song = songFromParts([{ instrument: GUITAR, notes: played(list, 120) }], lines, FOUR, 'My take 2.5')
    expect(song).toMatchObject({ title: 'My take 2.5', bpm: 120 })
    expect(song.tracks.map((track) => track.name)).toEqual(['Guitar'])
    const pitches = song.measures[0].map((bar) =>
      bar[0].flatMap((beat) =>
        Array.from(beat.notes).flatMap((note, string) =>
          note && !note.tied ? [GUITAR.tuning[string] + note.fret] : [],
        ),
      ),
    )
    expect(pitches).toEqual([
      [40, 52, 55, 59],
      [45, 57, 60, 64],
    ])
    // The second voice stays empty.
    expect(song.measures[0].every((bar) => bar[1].length === 1 && bar[1][0].empty)).toBe(true)
  })

  it('gives a band a track per part on one grid, without silent parts', () => {
    const bass = { name: 'Bass', program: 33, tuning: [28, 33, 38, 43], frets: 17, planned: false }
    // The guitar's triplets decide the first quarter; alone, the bass's late note would be a 16th.
    const guitar = played(
      [
        [0, 52],
        [0.33, 55],
        [0.67, 59],
        [1, 60],
        [4, 52],
      ],
      120,
    )
    const low = played(
      [
        [0, 28],
        [0.7, 31],
        [2, 33],
        [4, 40],
      ],
      120,
    )
    const placed = placeParts([guitar, low], lines, FOUR)
    expect(placed[1].map((chord) => chord.start)).toEqual([0, 320, 960, 1920])
    const song = songFromParts(
      [
        { instrument: { ...GUITAR, name: 'Second guitar' }, notes: [] },
        { instrument: GUITAR, notes: guitar },
        { instrument: bass, notes: low },
      ],
      lines,
      FOUR,
      'Band',
    )
    expect(song.tracks.map((track) => [track.name, track.strings])).toEqual([
      ['Guitar', GUITAR.tuning],
      ['Bass', bass.tuning],
    ])
    const pitches = (track: number, tuning: number[]) =>
      song.measures[track].flatMap((bar) =>
        bar[0].flatMap((beat) =>
          Array.from(beat.notes).flatMap((note) =>
            note && !note.tied ? [tuning[note.string] + note.fret] : [],
          ),
        ),
      )
    expect(pitches(0, GUITAR.tuning)).toEqual([52, 55, 59, 60, 52])
    expect(pitches(1, bass.tuning)).toEqual([28, 31, 33, 40])
  })
})
