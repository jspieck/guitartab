import { toRaw } from 'vue'
import Song, { type Beat, type Chord, type Note, type Track } from '../../stores/song'
import Duration from '../../utils/duration'
import { restOf } from '../../utils/durationUtils'
import type { NoteLengthCode } from '../../types/tab'
import { cloneData, editTransaction, executeCommand } from '../editor/editCommands'
import { splitIntoNoteValues } from '../editor/clipboard'
import { switchTrack } from '../editor/trackLoading'
import { addTracksCommand } from '../trackInsertion'

/**
 * What the writing commands share (Big win 44): beats and rests in a bar, a new note, a new
 * track added as one undo step.
 */

/** A beat with `ticks`' worth of note value (a plain value, dotted where needed), no notes yet. */
export function emptyBeat(stringCount: number, noteSize: number, dotted: boolean, rest: boolean): Beat {
  const beat = Song.defaultMeasure()
  const code = Duration.typeToString(noteSize)
  beat.duration = (rest ? restOf(code) : code) as Beat['duration']
  beat.dotted = dotted
  beat.notes = new Array(stringCount).fill(null)
  return beat
}

/** Rests that fill `ticks`. */
export function restBeats(stringCount: number, ticks: number): Beat[] {
  return splitIntoNoteValues(ticks).map(({ noteSize, dotted }) =>
    emptyBeat(stringCount, noteSize, dotted, true),
  )
}

/** The rhythm of `source` (length, dots, tuplet) as an empty beat; a rest unless `withNotes`. */
export function beatLike(source: Beat, stringCount: number, withNotes: boolean): Beat {
  const beat = Song.defaultMeasure()
  const code = String(source.duration).replace(/r$/, '') as NoteLengthCode
  beat.duration = (withNotes ? code : restOf(code)) as Beat['duration']
  beat.dotted = Boolean(source.dotted)
  beat.doubleDotted = Boolean(source.doubleDotted)
  beat.tuplet = source.tuplet ?? null
  if (source.tupletId != null) beat.tupletId = source.tupletId
  beat.notes = new Array(stringCount).fill(null)
  if (source.empty) beat.empty = true
  return beat
}

export function newNote(string: number, fret: number, more: Partial<Note> = {}): Note {
  return { ...Song.defaultNote(), velocity: 95, ...more, string, fret }
}

/** A voice that was never written: one empty whole rest (what new tracks have). */
export function placeholderVoice(stringCount: number): Beat[] {
  const beat = emptyBeat(stringCount, 64, false, true)
  beat.empty = true
  return [beat]
}

/**
 * Adds `track` with `voice1` (one beat list per bar) after the last track, other voices
 * empty, as one undo step, and shows it.
 */
export function addWrittenTrack(
  label: string,
  track: Track,
  voice1: Beat[][],
  chords?: Map<string, Chord>,
): number {
  const stringCount = track.numStrings
  const measures = voice1.map((voice) => [
    voice,
    ...Array.from({ length: Song.numVoices - 1 }, () => placeholderVoice(stringCount)),
  ])
  const library = new Map(
    [...(chords ?? new Map<string, Chord>())].map(([name, chord]) => [name, cloneData(toRaw(chord))]),
  )
  const newTrackId = Song.tracks.length
  editTransaction(label, () => {
    executeCommand(
      addTracksCommand(label, { tracks: [track], measures: [measures], chords: [library] }, newTrackId),
    )
  })
  switchTrack(newTrackId, 0, true)
  return newTrackId
}

/** The tick each beat of a bar starts at. */
export function beatStarts(beats: readonly Beat[]): number[] {
  let ticks = 0
  return beats.map((beat) => {
    const start = ticks
    ticks += Duration.getDurationOfNote(beat, false)
    return start
  })
}
