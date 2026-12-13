import { toRaw } from 'vue'
import Song, { type Beat, type Note, type Track } from '../../stores/song'
import Duration from '../../utils/duration'
import { maxFretFor } from '../../utils/keyboardShortcuts'
import { foldIntoRange, planFingering, type FretInstrument, type PlanBeat } from '../../utils/fingering'
import { harmonyPitch, keyName, type HarmonyInterval, type MusicalKey } from '../../utils/musicTheory'
import { keyAt } from '../harmonyContext'
import { cloneData, recordBarEdit } from '../editor/editCommands'
import { fillMeasure } from '../editor/barFilling'
import { requestDurationRender } from '../editor/renderCommands'
import { redrawTrack } from '../editor/layoutInvalidation'
import { orderedRange } from '../editor/rangeSelection'
import { isDrumTrack } from '../drumMixer'
import { freeChannels } from '../trackInsertion'
import { addWrittenTrack, beatLike, newNote, restBeats } from './writingSupport'

/**
 * Harmonizing a melody (audit Big win 44): every beat's top note gets a second note a third,
 * sixth or octave above or below, in the key (thirds are major or minor as the key has them),
 * written to the other voice of the same bars or to a new track. One undo step. Strings and
 * frets come from the fingering planner, around where the melody is played.
 */

export type HarmonyScope = 'selection' | 'track'
export type HarmonyTarget = 'voice' | 'track'

export interface HarmonizeOptions {
  trackId: number
  scope: HarmonyScope
  interval: HarmonyInterval
  /** 1 = above the melody, −1 = below. */
  direction: 1 | -1
  /** null: each bar's own key signature. */
  key: MusicalKey | null
  target: HarmonyTarget
}

export interface WritingResult {
  /** Notes written. */
  notes: number
  /** Notes moved an octave to fit the instrument. */
  folded: number
  /** Notes left out (no free string). */
  dropped: number
  /** The track the notes went to. */
  trackId: number
  /** Why nothing was written. */
  error?: string
}

/** The part of the voice to harmonize. */
interface Span {
  voiceId: number
  first: number
  last: number
  inScope: (blockId: number, beatId: number) => boolean
}

function spanOf(trackId: number, scope: HarmonyScope): Span {
  const range = orderedRange()
  if (scope === 'selection' && range != null && range[0].trackId === trackId) {
    const [start, end] = range
    return {
      voiceId: start.voiceId,
      first: start.blockId,
      last: end.blockId,
      inScope: (blockId, beatId) =>
        (blockId > start.blockId || beatId >= start.beatId) &&
        (blockId < end.blockId || beatId <= end.beatId),
    }
  }
  const voiceId = trackId === Song.currentTrackId ? Song.currentVoiceId : 0
  return { voiceId, first: 0, last: Song.numMeasures - 1, inScope: () => true }
}

function soundingPitch(note: Note, track: Track): number {
  return track.strings[note.string] + track.capo + note.fret
}

/** The beat's highest sounding note (dead notes don't count): the melody. */
function melodyOf(beat: Beat, track: Track): { note: Note; pitch: number } | null {
  if (String(beat.duration).endsWith('r')) return null
  let best: { note: Note; pitch: number } | null = null
  for (const note of beat.notes ?? []) {
    if (note == null || note.dead) continue
    const pitch = soundingPitch(note, track)
    if (best == null || pitch > best.pitch) best = { note, pitch }
  }
  return best
}

function instrumentOf(trackId: number): FretInstrument {
  const track = Song.tracks[trackId]
  return {
    tuning: track.strings.slice(0, track.numStrings),
    capo: track.capo,
    maxFret: Math.min(24, maxFretFor(Song.playBackInstrument[trackId]?.instrument)),
  }
}

/** One written beat: its rhythm, the harmony pitch (or none) and what the melody blocks. */
interface Planned {
  blockId: number
  beat: Beat
  pitch: number | null
  velocity: number
  tied: boolean
  blocked: Set<number>
}

/**
 * The other voice's (or new track's) bars `first`…`last`: the melody's rhythm, a harmony note
 * where the melody has one in scope, rests elsewhere.
 */
function harmonyBars(
  options: HarmonizeOptions,
  span: Span,
  sameTrack: boolean,
): { bars: Beat[][]; planned: Planned[]; folded: number } {
  const track = toRaw(Song.tracks[options.trackId])
  const instrument = instrumentOf(options.trackId)
  const stringCount = track.numStrings
  const bars: Beat[][] = []
  const planned: Planned[] = []
  let folded = 0
  let previous: { melody: number; harmony: number } | null = null
  for (let blockId = span.first; blockId <= span.last; blockId += 1) {
    const key = options.key ?? keyAt(blockId)
    const source = toRaw(Song.measures[options.trackId][blockId]?.[span.voiceId] ?? [])
    bars.push(
      source.map((beat, beatId) => {
        const melody = span.inScope(blockId, beatId) && !beat.empty ? melodyOf(beat, track) : null
        let pitch: number | null = null
        if (melody != null) {
          const wanted = harmonyPitch(melody.pitch, options.interval, options.direction, key)
          pitch = foldIntoRange(wanted, instrument)
          if (pitch !== wanted) folded += 1
        }
        const written = beatLike(beat, stringCount, pitch != null)
        // A tied melody note keeps its harmony note sounding (same pitch, same string).
        const tied =
          melody != null &&
          melody.note.tied &&
          previous?.melody === melody.pitch &&
          previous.harmony === pitch
        planned.push({
          blockId,
          beat: written,
          pitch,
          velocity: melody?.note.velocity ?? 95,
          tied,
          blocked: new Set(
            sameTrack ? (beat.notes ?? []).flatMap((note) => (note != null ? [note.string] : [])) : [],
          ),
        })
        previous = melody != null && pitch != null ? { melody: melody.pitch, harmony: pitch } : null
        return written
      }),
    )
  }
  return { bars, planned, folded }
}

/** Where the melody is played (median fret): the harmony stays near it. */
function melodyPosition(options: HarmonizeOptions, span: Span): number | null {
  const frets: number[] = []
  for (let blockId = span.first; blockId <= span.last; blockId += 1) {
    ;(toRaw(Song.measures[options.trackId][blockId]?.[span.voiceId]) ?? []).forEach((beat, beatId) => {
      if (!span.inScope(blockId, beatId)) return
      for (const note of beat.notes ?? []) if (note != null && note.fret > 0) frets.push(note.fret)
    })
  }
  if (frets.length === 0) return null
  return frets.sort((a, b) => a - b)[Math.floor(frets.length / 2)]
}

/** Puts the planned pitches on strings and frets; returns notes written and left out. */
function placeNotes(
  planned: Planned[],
  instrument: FretInstrument,
  target: number | null,
): { notes: number; dropped: number } {
  const beats: PlanBeat[] = planned.map((one) => ({
    notes: one.pitch == null ? [] : [{ pitch: one.pitch, tied: one.tied }],
    blocked: one.blocked,
  }))
  const plan = planFingering(beats, instrument, { target })
  let notes = 0
  let dropped = 0
  planned.forEach((one, index) => {
    if (one.pitch == null) return
    const place = plan.placements[index][0]
    if (place == null) {
      dropped += 1
      one.beat.duration = `${String(one.beat.duration).replace(/r$/, '')}r` as Beat['duration']
      return
    }
    one.beat.notes[place.string] = newNote(place.string, place.fret, {
      velocity: one.velocity,
      tied: one.tied,
    })
    notes += 1
  })
  return { notes, dropped }
}

/** The voice the harmony goes to: voice 2 for voice 1, else voice 1. */
export function harmonyVoice(voiceId: number): number {
  return voiceId === 0 ? 1 : 0
}

/** A bar of the target voice already holds notes: the harmony would overwrite them. */
function occupiedBar(trackId: number, voiceId: number, first: number, last: number): number | null {
  for (let blockId = first; blockId <= last; blockId += 1) {
    const beats = toRaw(Song.measures[trackId][blockId]?.[voiceId]) ?? []
    if (beats.some((beat) => !beat.empty && (beat.notes ?? []).some((note) => note != null))) return blockId
  }
  return null
}

/** The key the harmony uses, for the dialog: the given one, else the first bar's. */
export function harmonyKeyLabel(key: MusicalKey | null, trackId: number, scope: HarmonyScope): string {
  return keyName(key ?? keyAt(spanOf(trackId, scope).first))
}

/** Harmonizes the melody of the selection or the part: one undo step. */
export function harmonize(options: HarmonizeOptions): WritingResult {
  const { trackId } = options
  const fail = (error: string): WritingResult => ({ notes: 0, folded: 0, dropped: 0, trackId, error })
  if (isDrumTrack(trackId)) return fail('Drum tracks have no melody to harmonize.')
  const span = spanOf(trackId, options.scope)
  const instrument = instrumentOf(trackId)
  const target = melodyPosition(options, span)
  if (options.target === 'voice') {
    if (Song.numVoices < 2) return fail('This song has only one voice.')
    const voiceId = harmonyVoice(span.voiceId)
    const busy = occupiedBar(trackId, voiceId, span.first, span.last)
    if (busy != null)
      return fail(
        `Voice ${voiceId + 1} already has notes in bar ${busy + 1}. Clear it first, or write the harmony to a new track.`,
      )
    const { bars, planned, folded } = harmonyBars(options, span, true)
    const placed = placeNotes(planned, instrument, target)
    if (placed.notes === 0) return fail('The selection has no notes to harmonize.')
    const blockIds = bars.map((_, i) => span.first + i)
    recordBarEdit('Harmonize', { trackId, blockIds }, () => {
      bars.forEach((beats, i) => {
        const blockId = span.first + i
        Song.measures[trackId][blockId][voiceId] = beats
        requestDurationRender(trackId, blockId, voiceId)
        fillMeasure(trackId, blockId, voiceId)
      })
    })
    redrawTrack(trackId, Song.currentVoiceId)
    return { ...placed, folded, trackId }
  }

  const { bars, planned, folded } = harmonyBars(options, span, false)
  const placed = placeNotes(planned, instrument, target)
  if (placed.notes === 0) return fail('The selection has no notes to harmonize.')
  const source = toRaw(Song.tracks[trackId])
  const stringCount = source.numStrings
  const voice1 = Array.from({ length: Song.numMeasures }, (_, blockId) =>
    blockId >= span.first && blockId <= span.last
      ? bars[blockId - span.first]
      : restBeats(stringCount, Duration.getDurationOfBar(Song.measureMeta[blockId])),
  )
  const [channel] = freeChannels()
  const added: Track = {
    ...cloneData(source),
    name: `${source.name || 'Track'} (harmony)`,
    channel: { index: channel, effectChannel: channel },
    primaryChannel: channel,
  }
  delete added.eq
  delete added.compressor
  const newTrackId = addWrittenTrack('Harmonize', added, voice1)
  return { ...placed, folded, trackId: newTrackId }
}
