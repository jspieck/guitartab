import { planFingering } from '../../utils/fingering'
import type { MidiEvent, MidiFileData } from '../import/midiFile'
import { buildSongFromMidi, type ImportedSong } from '../midiImport'
import { quartersAt, writtenTempo, type BarLines, type Meter } from './beatMap'
import type { HeardNote } from './noteExtraction'

/**
 * Heard notes and bar lines → a song with a track per part, through the MIDI import. The notes are put on
 * 16ths or triplets first and last until the next ones start: note ends are heard badly, and as
 * they are they fill the tab with short rests and a needless second voice. Pure.
 */

export interface TranscribedInstrument {
  name: string
  /** General MIDI program */
  program: number
  /** open strings (MIDI pitches), lowest first */
  tuning: readonly number[]
  /** semitones a string is played up to */
  frets: number
  /** plan the fingering; else every note takes the lowest fret (closer to how bass is played) */
  planned: boolean
}

export const TICKS_PER_QUARTER = 480
const SIXTEENTH = TICKS_PER_QUARTER / 4
const TRIPLET = TICKS_PER_QUARTER / 3
/** Notes starting within this (seconds) are one chord, strummed or picked together. */
const CHORD_SPREAD = 0.045
/** How much better triplets must fit a quarter: less when most of the song's quarters are triplets. */
const TRIPLET_BIAS = { rare: 0.4, common: 1.6 }

export interface PlacedChord {
  /** ticks from the first bar line */
  start: number
  end: number
  notes: { pitch: number; level: number }[]
}

interface Chord {
  /** quarters */
  at: number
  end: number
  notes: Map<number, number>
}

function chordsOf(notes: readonly HeardNote[], toQuarters: (seconds: number) => number): Chord[] {
  const groups: HeardNote[][] = []
  for (const note of [...notes].sort((a, b) => a.start - b.start)) {
    const group = groups[groups.length - 1]
    if (group != null && note.start - group[0].start <= CHORD_SPREAD) group.push(note)
    else groups.push([note])
  }
  return groups.map((group) => {
    const pitches = new Map<number, number>()
    for (const { pitch, level } of group) pitches.set(pitch, Math.max(level, pitches.get(pitch) ?? 0))
    return {
      at: toQuarters(group.reduce((sum, note) => sum + note.start, 0) / group.length),
      end: toQuarters(Math.max(...group.map((note) => note.end))),
      notes: pitches,
    }
  })
}

/** Which quarters are played in triplets: where they fit clearly better than 16ths. */
function tripletQuarters(positions: readonly number[]): Set<number> {
  const fits = new Map<number, { straight: number; triplet: number }>()
  for (const at of positions) {
    const quarter = Math.floor(at)
    const miss = (steps: number) => ((at - quarter) * steps - Math.round((at - quarter) * steps)) / steps
    const fit = fits.get(quarter) ?? { straight: 0, triplet: 0 }
    fit.straight += miss(4) ** 2
    fit.triplet += miss(3) ** 2
    fits.set(quarter, fit)
  }
  const pick = (bias: number) =>
    [...fits].filter(([, fit]) => fit.triplet < bias * fit.straight).map(([quarter]) => quarter)
  // Quarters with a note between the beats tell which kind of song it is.
  const telling = new Set(
    positions.filter((at) => Math.abs(at - Math.round(at)) > 0.125).map((at) => Math.floor(at)),
  )
  const triplets = pick(1).filter((quarter) => telling.has(quarter)).length
  return new Set(pick(triplets > telling.size / 2 ? TRIPLET_BIAS.common : TRIPLET_BIAS.rare))
}

/**
 * Each part's chords on the grid, lasting until its next one (or until a clear silence). Which
 * quarters are triplets is decided for all parts together: a band plays one rhythm.
 */
export function placeParts(
  parts: readonly (readonly HeardNote[])[],
  lines: BarLines,
  meter: Meter,
): PlacedChord[][] {
  const chords = parts.map((notes) =>
    chordsOf(notes, (seconds) => Math.max(0, quartersAt(lines, meter, seconds))),
  )
  const triplets = tripletQuarters(chords.flatMap((part) => part.map((chord) => chord.at)))
  return chords.map((part) => placeChords(part, triplets))
}

function placeChords(chords: readonly Chord[], triplets: ReadonlySet<number>): PlacedChord[] {
  const byStart = new Map<number, PlacedChord>()
  for (const chord of chords) {
    const grid = triplets.has(Math.floor(chord.at)) ? TRIPLET : SIXTEENTH
    const start = Math.round((chord.at * TICKS_PER_QUARTER) / grid) * grid
    const end = Math.max(start + grid, Math.ceil(chord.end) * TICKS_PER_QUARTER)
    const here = byStart.get(start) ?? { start, end, notes: [] }
    here.end = Math.max(here.end, end)
    for (const [pitch, level] of chord.notes)
      if (!here.notes.some((note) => note.pitch === pitch)) here.notes.push({ pitch, level })
    byStart.set(start, here)
  }
  const placed = [...byStart.values()].sort((a, b) => a.start - b.start)
  placed.forEach((chord, i) => {
    const next = placed[i + 1]?.start
    // Up to a quarter of silence before the next chord is just a note not held long enough.
    if (next != null && next - chord.end <= TICKS_PER_QUARTER) chord.end = next
  })
  return placed
}

const event = (parts: Partial<MidiEvent>): MidiEvent => ({
  delta: 0,
  type: 'MIDI',
  midiChannel: 0,
  metaType: 0,
  metaData: [],
  midiEventType: 0,
  parameter1: 0,
  ...parts,
})

type TimedEvent = { tick: number; event: MidiEvent }

function songEvents(meter: Meter, bpm: number): TimedEvent[] {
  const tempo = Math.round(60_000_000 / bpm)
  return [
    { type: 'meta', metaType: 0x51, metaData: [tempo >> 16, (tempo >> 8) & 255, tempo & 255] },
    { type: 'meta', metaType: 0x58, metaData: [meter.numerator, Math.log2(meter.denominator), 24, 8] },
  ].map((parts) => ({ tick: 0, event: event(parts) }))
}

function partEvents(chords: readonly PlacedChord[], midiChannel: number, program: number): TimedEvent[] {
  const timed = [{ tick: 0, event: event({ midiChannel, midiEventType: 0x0c, parameter1: program }) }]
  const note = (tick: number, midiEventType: number, parameter1: number, parameter2: number) =>
    timed.push({ tick, event: event({ midiChannel, midiEventType, parameter1, parameter2 }) })
  for (const { start, end, notes } of chords) {
    for (const { pitch, level } of notes) {
      note(start, 0x09, pitch, Math.round(40 + 80 * Math.min(1, level)))
      note(end, 0x08, pitch, 0)
    }
  }
  return timed
}

function asTrack(timed: TimedEvent[]): MidiFileData['tracks'][number] {
  // Note offs first, so a repeated note ends before it starts again.
  timed.sort((a, b) => a.tick - b.tick || a.event.midiEventType - b.event.midiEventType)
  let tick = 0
  const events = timed.map((entry) => {
    entry.event.delta = entry.tick - tick
    tick = entry.tick
    return entry.event
  })
  return { trackName: '', events, byteLength: 0 }
}

/** Moves the first voice's notes to the strings the fingering planner picks. */
function refinger(song: ImportedSong, track: number, instrument: TranscribedInstrument): void {
  const beats = song.measures[track].flatMap((bar) => bar[0])
  const notes = beats.map((beat) => Array.from(beat.notes).flatMap((note) => (note ? [note] : [])))
  const plan = planFingering(
    notes.map((chord) => ({
      notes: chord.map((note) => ({ pitch: instrument.tuning[note.string] + note.fret, tied: note.tied })),
    })),
    { tuning: instrument.tuning, capo: 0, maxFret: instrument.frets },
  )
  // A note the planner can't place would be lost: then the import's strings are as good.
  if (plan.dropped > 0) return
  beats.forEach((beat, i) => {
    if (notes[i].length === 0) return
    beat.notes = instrument.tuning.map(() => null)
    plan.placements[i].forEach((place, k) => {
      if (place != null) beat.notes[place.string] = { ...notes[i][k], string: place.string, fret: place.fret }
    })
  })
}

export interface TranscribedNotes {
  instrument: TranscribedInstrument
  notes: readonly HeardNote[]
}

/** A track per part; parts without notes are left out. */
export function songFromParts(
  heard: readonly TranscribedNotes[],
  lines: BarLines,
  meter: Meter,
  title: string,
): ImportedSong {
  const parts = heard.filter((part) => part.notes.length > 0)
  const placed = placeParts(
    parts.map((part) => part.notes),
    lines,
    meter,
  )
  const midi: MidiFileData = {
    format: 1,
    numTracks: parts.length + 1,
    ticksPerBeat: TICKS_PER_QUARTER,
    tracks: [
      asTrack(songEvents(meter, writtenTempo(lines, meter))),
      ...parts.map(({ instrument }, i) => asTrack(partEvents(placed[i], i, instrument.program))),
    ],
  }
  const song = buildSongFromMidi(midi, title, { tunings: parts.map((part) => [...part.instrument.tuning]) })
  song.title = title
  parts.forEach(({ instrument }, i) => {
    song.tracks[i].name = instrument.name
    if (instrument.planned) refinger(song, i, instrument)
  })
  return song
}
