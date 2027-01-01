import { toRaw } from 'vue'
import Song, { type Beat } from '../../stores/song'
import { chordsOfBar, hasChordLine } from '../../utils/chordLine'
import Duration from '../../utils/duration'
import { planFingering, type FretInstrument } from '../../utils/fingering'
import { BASS, track } from '../../data/songBuilder'
import { trackOrder } from '../harmonyContext'
import { parseChordName } from '../../utils/musicTheory'
import { splitIntoNoteValues } from '../editor/clipboard'
import { freeChannels } from '../trackInsertion'
import { bassLine, beatTicksOf, type BarChords, type BassStyle, type ChordChange } from './bassPattern'
import { addWrittenTrack, beatStarts, emptyBeat, newNote } from './writingSupport'
import type { WritingResult } from './harmonize'

/**
 * A bass line from the song's chord names (audit Big win 44), written to a new bass track:
 * the song's chord line, else the names on the first track that has any (the shown one first), a
 * bass note pattern per
 * style (`bassPattern.ts`), fingered on a 4-string bass. One undo step.
 */

const BASS_NECK: FretInstrument = { tuning: BASS, capo: 0, maxFret: 17 }
/** Chord changes snap to sixteenths (a chord on a triplet beat moves to the nearest one). */
const SNAP = 4

/** Whether the song says its chords: in its chord line or as names on a track. */
export const songHasChords = (): boolean => hasChordLine(Song.measureMeta) || chordTrack() != null

/** The track whose chord names the bass follows: the shown one if it has any, else the first that does. */
export function chordTrack(): number | null {
  const measures = toRaw(Song.measures)
  return (
    trackOrder().find((trackId) =>
      (measures[trackId] ?? []).some((voices) =>
        (voices?.[0] ?? []).some((beat) => beat?.chord?.name?.trim()),
      ),
    ) ?? null
  )
}

/**
 * The chord changes of every bar: the song's chord line, or the chord names of `trackId` for a
 * song without one. A chord lasts until the next.
 */
export function songChordBars(trackId: number | null = chordTrack()): BarChords[] {
  const measures = toRaw(Song.measures)
  const line = hasChordLine(Song.measureMeta)
  const named = (blockId: number): { start: number; name?: string }[] => {
    if (line) return chordsOfBar(Song.measureMeta[blockId]).map(({ tick, name }) => ({ start: tick, name }))
    const beats = toRaw(measures[trackId ?? -1]?.[blockId]?.[0]) ?? []
    return beatStarts(beats).map((start, beatId) => ({ start, name: beats[beatId]?.chord?.name?.trim() }))
  }
  // undefined until the first chord name: the bass rests before it
  let current: ChordChange | undefined
  return Song.measureMeta.map((meta, blockId) => {
    const ticks = Duration.getDurationOfBar(meta)
    const changes: ChordChange[] = current != null ? [{ at: 0, chord: current.chord }] : []
    for (const { start, name } of named(blockId)) {
      const at = Math.round(start / SNAP) * SNAP
      if (!name || at >= ticks) continue
      const change = { at, chord: parseChordName(name) }
      if (changes[changes.length - 1]?.at === at) changes[changes.length - 1] = change
      else changes.push(change)
    }
    current = changes[changes.length - 1] ?? current
    return { ticks, beatTicks: beatTicksOf(meta.numerator, meta.denominator), changes }
  })
}

const STYLE_NAMES: Record<BassStyle, string> = { roots: 'roots', rootFifth: 'root–fifth', walking: 'walking' }

/** Adds a bass track playing the chords in `style`: one undo step. */
export function addBassLine(style: BassStyle): WritingResult {
  if (!songHasChords())
    return {
      notes: 0,
      folded: 0,
      dropped: 0,
      trackId: Song.currentTrackId,
      error: 'The song has no chord names yet. Write them on the chord line or above the beats first.',
    }
  const events = bassLine(songChordBars(), style)
  const stringCount = BASS.length
  // Long notes become tied note values; each piece is a beat.
  const pieces: { beat: Beat; pitch: number | null; tied: boolean }[][] = events.map((bar) =>
    bar.flatMap((event) =>
      splitIntoNoteValues(event.ticks).map(({ noteSize, dotted }, i) => ({
        beat: emptyBeat(stringCount, noteSize, dotted, event.pitch == null),
        pitch: event.pitch,
        tied: i > 0 && event.pitch != null,
      })),
    ),
  )
  const flat = pieces.flat()
  const plan = planFingering(
    flat.map((piece) => ({ notes: piece.pitch == null ? [] : [{ pitch: piece.pitch, tied: piece.tied }] })),
    BASS_NECK,
  )
  let notes = 0
  let dropped = 0
  flat.forEach((piece, index) => {
    if (piece.pitch == null) return
    const place = plan.placements[index][0]
    if (place == null) {
      dropped += 1
      piece.beat.duration = `${String(piece.beat.duration)}r` as Beat['duration']
      return
    }
    piece.beat.notes[place.string] = newNote(place.string, place.fret, { velocity: 100, tied: piece.tied })
    if (!piece.tied) notes += 1
  })
  const [channel] = freeChannels()
  const bass = track(`Bass (${STYLE_NAMES[style]})`, BASS, 33, channel, { red: 70, green: 90, blue: 200 })
  const trackId = addWrittenTrack(
    'Bass line from chords',
    bass,
    pieces.map((bar) => bar.map((piece) => piece.beat)),
  )
  return { notes, folded: 0, dropped, trackId }
}
