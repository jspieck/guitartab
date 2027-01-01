import { toRaw } from 'vue'
import Song, { type Beat } from '../stores/song'
import { songState } from '../stores/songState'
import Duration from '../utils/duration'
import { chordLineAt } from '../utils/chordLine'
import { keyFifths } from '../utils/keySignature'
import { keyFromSignature, parseChordName, type MusicalKey, type ParsedChord } from '../utils/musicTheory'

/**
 * Where the song is harmonically (audit Big win 44): the key of a bar and the chord sounding
 * at a beat, read from the bar key signatures, the song's chord line (Big win 53) and, where it
 * says nothing, the chord names on the tracks (`beat.chord`). Used by the
 * fretboard overlay, the chord dialog's suggestions and the writing commands. In the lazy
 * `music-theory` chunk.
 */

/** Bars searched back for the chord that is still sounding. */
const LOOK_BACK = 64

/** measures[track][bar][voice][beat] */
type Measures = readonly (readonly (readonly (readonly Beat[] | undefined)[] | undefined)[] | undefined)[]

/** The key the bar's key signature gives. */
export function keyAt(blockId: number): MusicalKey {
  const meta = Song.measureMeta[blockId] ?? Song.measureMeta[0]
  return keyFromSignature(keyFifths(meta), Boolean(meta?.keyMinor))
}

/** Ticks from the bar start to beat `beatId` of a voice. */
export function beatStart(beats: readonly Beat[], beatId: number): number {
  let ticks = 0
  for (let i = 0; i < beatId && i < beats.length; i += 1) ticks += Duration.getDurationOfNote(beats[i], false)
  return ticks
}

export interface FoundChord {
  /** null for a chord name that isn't a chord ("N.C."): no chord sounds there. */
  chord: ParsedChord | null
  name: string
  blockId: number
  /** where a track names it; the chord line belongs to no track */
  trackId?: number
  beatId?: number
}

/**
 * The last chord name of a track at or before `tick` of bar `blockId` (`before`: strictly
 * before it), on the first track in `order` that has one in reach. Chord names live on the
 * first voice.
 */
export function findChord(
  measures: Measures,
  order: readonly number[],
  blockId: number,
  tick: number,
  before = false,
): FoundChord | null {
  for (const trackId of order) {
    const bars = measures[trackId]
    if (bars == null) continue
    for (let bar = Math.min(blockId, bars.length - 1); bar >= 0 && bar >= blockId - LOOK_BACK; bar -= 1) {
      const beats = bars[bar]?.[0] ?? []
      let found: FoundChord | null = null
      let ticks = 0
      beats.forEach((beat, beatId) => {
        const reached = bar < blockId || (before ? ticks < tick : ticks <= tick)
        const name = beat?.chord?.name?.trim()
        if (reached && name) found = { chord: parseChordName(name), name, trackId, blockId: bar, beatId }
        ticks += Duration.getDurationOfNote(beat, false)
      })
      if (found != null) return found
    }
  }
  return null
}

/** The shown track first, then the others in order. */
export function trackOrder(first = Song.currentTrackId): number[] {
  return [first, ...Song.tracks.map((_, trackId) => trackId).filter((trackId) => trackId !== first)]
}

/** The chord sounding at a beat of the shown track: the song's chord line, else any track's names; or null. */
export function chordAtBeat(
  blockId: number,
  voiceId: number,
  beatId: number,
  before = false,
): FoundChord | null {
  const measures = toRaw(Song.measures) as unknown as Measures
  const beats = measures[Song.currentTrackId]?.[blockId]?.[voiceId] ?? []
  const inLine = chordLineAt(toRaw(songState).measureMeta, blockId, beatStart(beats, beatId), before)
  if (inLine) return { chord: parseChordName(inLine.name), name: inLine.name, blockId: inLine.bar }
  return findChord(measures, trackOrder(), blockId, beatStart(beats, beatId), before)
}
