import type { Beat, MeasureMetaInfo, Track } from '../types/song'
import Duration from './duration'

/**
 * Consistency rules of the song data that every edit must keep (audit Big win 35). A command
 * that breaks one shows up much later as a rendering or playback bug somewhere else, so the
 * dev build checks them after every command (`services/editor/songInvariantCheck.ts`) and the
 * unit, property and e2e tests fail on any problem.
 *
 * Pure: takes plain song data, so it runs on snapshots, imported files and in node.
 */
export interface SongData {
  measures: Beat[][][][]
  measureMeta: MeasureMetaInfo[]
  tracks: Track[]
}

/** Tick rounding of tuplets (5:4, 7:4 …) and grace notes; below this nothing is missing. */
const TOLERANCE = 0.5
const NOTE_CODES = new Set(['w', 'h', 'q', 'e', 's', 't', 'z', 'o'])
/** Frets beyond this are a bug, not a long neck (drum tracks store MIDI notes, up to 127). */
const MAX_FRET = 40
const MAX_DRUM_NOTE = 127
/** Report at most this many problems: one broken command can break every bar. */
const LIMIT = 20

export function songInvariantProblems(song: SongData): string[] {
  const problems: string[] = []
  const add = (text: string) => {
    if (problems.length < LIMIT) problems.push(text)
  }
  const barCount = song.measureMeta.length
  if (song.tracks.length !== song.measures.length)
    add(`${song.tracks.length} tracks but bars for ${song.measures.length}`)

  song.measureMeta.forEach((meta, blockId) => {
    if (meta == null) add(`bar ${blockId} has no settings`)
    else if (!(meta.numerator > 0 && meta.denominator > 0))
      add(`bar ${blockId}: time signature ${meta.numerator}/${meta.denominator}`)
  })

  song.measures.forEach((bars, trackId) => {
    const track = song.tracks[trackId]
    if (track == null) return
    if (bars.length !== barCount) add(`track ${trackId} has ${bars.length} bars, the song ${barCount}`)
    bars.forEach((voices, blockId) => {
      const where = `track ${trackId} bar ${blockId}`
      if (!Array.isArray(voices) || voices.length === 0) {
        add(`${where} has no voices`)
        return
      }
      const meta = song.measureMeta[blockId]
      const barLength = meta != null ? Duration.getDurationOfBar(meta) : Infinity
      voices.forEach((beats, voiceId) => {
        checkVoice(song, track, trackId, blockId, voiceId, beats, barLength, add)
      })
    })
  })
  return problems
}

function checkVoice(
  song: SongData,
  track: Track,
  trackId: number,
  blockId: number,
  voiceId: number,
  beats: Beat[],
  barLength: number,
  add: (text: string) => void,
): void {
  const where = `track ${trackId} bar ${blockId} voice ${voiceId}`
  if (!Array.isArray(beats) || beats.length === 0) {
    add(`${where} has no beats`)
    return
  }
  let ticks = 0
  beats.forEach((beat, beatId) => {
    const at = `${where} beat ${beatId}`
    if (beat == null) {
      add(`${at} is missing`)
      return
    }
    if (!NOTE_CODES.has(String(beat.duration).replace(/r$/, ''))) add(`${at}: duration "${beat.duration}"`)
    // "No tuplet" is null; any other value must be a tuplet Duration knows (-1 counted negative).
    if (beat.tuplet != null && Duration.tupletToNumOfSubstitutedNotes(beat.tuplet) === 0)
      add(`${at}: tuplet ${beat.tuplet}`)
    ticks += Duration.getDurationOfNote(beat, false)
    checkNotes(song, track, trackId, blockId, voiceId, beatId, beat, add)
  })
  // Empty placeholder voices (a second voice never written) hold one empty beat of any length.
  const placeholder = beats.every((beat) => beat?.empty)
  if (!placeholder && ticks > barLength + TOLERANCE)
    add(`${where} is overfull: ${round(ticks)} of ${round(barLength)} ticks`)
  checkTuplets(beats, where, add)
}

function checkNotes(
  song: SongData,
  track: Track,
  trackId: number,
  blockId: number,
  voiceId: number,
  beatId: number,
  beat: Beat,
  add: (text: string) => void,
): void {
  const at = `track ${trackId} bar ${blockId} voice ${voiceId} beat ${beatId}`
  const notes = beat.notes ?? []
  const drumMap = track.drumMap
  // Same rule as `isDrumTrack` (services/drumMixer.ts), without the playback settings.
  const drums = drumMap != null || (track.channel?.index ?? track.primaryChannel) === 9
  for (let string = 0; string < notes.length; string += 1) {
    const note = notes[string]
    if (note == null) continue
    if (string >= track.numStrings) {
      add(`${at}: note on string ${string}, the track has ${track.numStrings}`)
      continue
    }
    const maxFret = drums ? MAX_DRUM_NOTE : MAX_FRET
    if (!Number.isInteger(note.fret) || note.fret < 0 || note.fret > maxFret)
      add(`${at} string ${string}: fret ${note.fret}`)
    if (drumMap != null && drumMap[string] !== note.fret)
      add(`${at}: drum ${note.fret} on the line of drum ${drumMap[string]}`)
    if (note.tied) checkTie(song, trackId, voiceId, string, note.tiedTo, at, add)
  }
}

/** A tied note's recorded origin is an existing note on the same string of the same voice. */
function checkTie(
  song: SongData,
  trackId: number,
  voiceId: number,
  string: number,
  tiedTo: { blockId: number; beatId: number } | undefined,
  at: string,
  add: (text: string) => void,
): void {
  // -1/-1 is the default note's value: the origin was not recorded (pasted and split beats).
  if (tiedTo == null || tiedTo.blockId < 0) return
  const from = song.measures[trackId]?.[tiedTo.blockId]?.[voiceId]?.[tiedTo.beatId]
  if (from == null)
    add(`${at} string ${string}: tied to bar ${tiedTo.blockId} beat ${tiedTo.beatId}, which does not exist`)
  else if (from.notes?.[string] == null)
    add(
      `${at} string ${string}: tied to bar ${tiedTo.blockId} beat ${tiedTo.beatId}, which has no note there`,
    )
}

/**
 * Tuplet groups (consecutive beats with the same `tupletId` and tuplet) must be complete: n
 * tuplet notes of value v take the time of the plain notes they replace, so a complete group's
 * plain length is n × v (or several such sets). Equivalently, the plain length divided by n is
 * a whole number of 128ths (0.5 ticks): three triplet eighths (24 / 3 = 8) or one dotted
 * triplet quarter (24 / 3) are complete, two triplet eighths (16 / 3) are not.
 */
function checkTuplets(beats: Beat[], where: string, add: (text: string) => void): void {
  let start = 0
  while (start < beats.length) {
    const first = beats[start]
    if (first?.tuplet == null || Duration.tupletToNumOfSubstitutedNotes(first.tuplet) === 0) {
      start += 1
      continue
    }
    let end = start + 1
    while (
      end < beats.length &&
      beats[end]?.tuplet === first.tuplet &&
      beats[end]?.tupletId === first.tupletId
    ) {
      end += 1
    }
    const plain = beats
      .slice(start, end)
      .reduce((sum, beat) => sum + Duration.getDurationOfNote(beat, true), 0)
    const perNote = (plain / first.tuplet) * 2
    if (Math.abs(perNote - Math.round(perNote)) > 1e-6)
      add(
        `${where} beats ${start}–${end - 1}: incomplete ${first.tuplet}-tuplet (${round(plain)} plain ticks)`,
      )
    start = end
  }
}

function round(value: number): number {
  return Math.round(value * 100) / 100
}
