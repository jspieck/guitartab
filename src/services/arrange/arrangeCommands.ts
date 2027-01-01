import { toRaw } from 'vue'
import Song, { type Beat, type Chord, type Note, type Track } from '../../stores/song'
import { showNotification } from '../../stores/notificationState'
import { chordNamesPerBar, hasChordLine } from '../../utils/chordLine'
import Duration from '../../utils/duration'
import { maxFretFor } from '../../utils/keyboardShortcuts'
import {
  foldIntoRange,
  planFingering,
  planSummary,
  type FingeringOptions,
  type FingeringPlan,
  type FretInstrument,
  type PlanBeat,
} from '../../utils/fingering'
import { HARMONIC_NODES } from '../../utils/harmonics'
import { simplifyBar, type EasyOptions, type SourceEvent } from '../../utils/easyVersion'
import { transposeChordName, transposeKeyFifths } from '../../utils/songTranspose'
import {
  cloneData,
  editTransaction,
  executeCommand,
  recordBarEdit,
  type EditCommand,
} from '../editor/editCommands'
import { recordTrackEdit } from '../editor/songSettingsCommands'
import { refreshTrack } from '../editor/barFilling'
import { redrawTrack } from '../editor/layoutInvalidation'
import { requestFullRender } from '../editor/renderCommands'
import { orderedRange } from '../editor/rangeSelection'
import { switchTrack } from '../editor/trackLoading'
import { notifySongDataChanged } from '../appEvents'
import { isDrumTrack } from '../drumMixer'
import { addTracksCommand, freeChannels } from '../trackInsertion'

/**
 * Arranging a part for the player's hands (audit Big win 40): another tuning or capo with the
 * same pitches, another position on the neck, an easy version as a new track, and the whole
 * song in another key. Every command is one undo step. The choices of strings and frets come
 * from `utils/fingering.ts`. A lazy chunk (`arrange`), loaded by the Arrange dialog and the
 * track settings dialog.
 */

/** Frets the planner may use; the neck goes higher, hands rarely do. */
const PLAN_MAX_FRET = 24
/**
 * A new tuning keeps notes on their strings unless that costs more than this (in frets of
 * hand movement), so the tab stays recognisable: half a step down is every fret one higher.
 */
const RETUNE_KEEP_STRINGS = 4

export interface ArrangeResult {
  /** Notes whose string or fret changed. */
  moved: number
  /** Notes moved by an octave to fit the instrument. */
  folded: number
  /** Notes left out (no string for them). */
  dropped: number
  highestFret: number
  /** Hand shifts of more than two frets. */
  shifts: number
  /** Natural harmonics with no node for their pitch any more: now fretted notes. */
  harmonics: number
}

/** A beat of the song with where it is. */
interface BeatSlot {
  blockId: number
  voiceId: number
  /** The plain beat, for reading (planning reads every note of a part). */
  beat: Beat
  /** Its position in the voice, to write through the reactive song (so the tab updates). */
  beatId: number
  /** Start in ticks from the bar start. */
  start: number
  end: number
}

function instrumentOf(tuning: readonly number[], capo: number, trackId: number): FretInstrument {
  const neck = Math.min(PLAN_MAX_FRET, maxFretFor(Song.playBackInstrument[trackId]?.instrument))
  return { tuning: [...tuning], capo, maxFret: neck }
}

function currentInstrument(trackId: number): FretInstrument {
  const track = Song.tracks[trackId]
  return instrumentOf(track.strings.slice(0, track.numStrings), track.capo, trackId)
}

/** A natural harmonic at a node sounds its interval above the open string, not its fret. */
function naturalHarmonic(note: Note): boolean {
  return note.artificialStyle === 'N.H.' && HARMONIC_NODES[note.fret] != null
}

function pitchOf(note: Note, track: Track): number {
  const above = naturalHarmonic(note) ? HARMONIC_NODES[note.fret] : note.fret
  return track.strings[note.string] + track.capo + above
}

/** The voice's beats in bars `first`…`last` (all beats; `start`/`end` in ticks). */
function voiceSlots(trackId: number, voiceId: number, first: number, last: number): BeatSlot[] {
  const slots: BeatSlot[] = []
  const bars = toRaw(Song.measures[trackId])
  for (let blockId = first; blockId <= last; blockId += 1) {
    let ticks = 0
    ;(bars[blockId]?.[voiceId] ?? []).forEach((beat, beatId) => {
      const length = Duration.getDurationOfNote(beat, false)
      slots.push({ blockId, voiceId, beat, beatId, start: ticks, end: ticks + length })
      ticks += length
    })
  }
  return slots
}

function notesOf(beat: Beat): Note[] {
  return (beat.notes ?? []).filter((note): note is Note => note != null)
}

/** Strings `others` sound on while `slot` plays (another voice of the same bar). */
function blockedBy(
  others: readonly BeatSlot[],
  slot: BeatSlot,
  strings: (beat: Beat) => number[],
): Set<number> {
  const blocked = new Set<number>()
  for (const other of others) {
    if (other.blockId !== slot.blockId || other.end <= slot.start || other.start >= slot.end) continue
    for (const string of strings(other.beat)) blocked.add(string)
  }
  return blocked
}

interface Planned {
  trackId: number
  slots: BeatSlot[]
  beats: PlanBeat[]
  /** The notes behind each `PlanBeat` note. */
  notes: Note[][]
  plan: FingeringPlan
  folded: number
}

/**
 * Plans one voice's notes on `instrument`. Pitches come from the track as it is now, moved
 * by `semitones`; `pinned` keeps notes where they are (ties into or out of a selection).
 */
function planVoice(
  trackId: number,
  slots: BeatSlot[],
  instrument: FretInstrument,
  options: FingeringOptions & {
    semitones?: number
    blocked?: (slot: BeatSlot) => Set<number>
    pinned?: Set<Note>
  },
): Planned {
  const track = toRaw(Song.tracks[trackId])
  let folded = 0
  const notes: Note[][] = []
  const beats = slots.map((slot) => {
    const beatNotes = notesOf(slot.beat)
    notes.push(beatNotes)
    return {
      blocked: options.blocked?.(slot),
      notes: beatNotes.map((note) => {
        const pitch = pitchOf(note, track) + (options.semitones ?? 0)
        const fitted = foldIntoRange(pitch, instrument)
        if (fitted !== pitch) folded += 1
        return {
          pitch: fitted,
          // A harmonic that has to be fretted is free to go anywhere: the hand was not there.
          string: naturalHarmonic(note) ? undefined : note.string,
          fixedString: options.pinned?.has(note) ? note.string : undefined,
          tied: note.tied,
          harmonic: naturalHarmonic(note),
          legato: note.slide || note.pullDown,
        }
      }),
    }
  })
  return { trackId, slots, beats, notes, plan: planFingering(beats, instrument, options), folded }
}

/** Moves the planned notes to their strings and frets (in place); returns how many changed. */
function applyPlanned(planned: Planned, stringCount: number): { moved: number; dropped: number } {
  let moved = 0
  let dropped = 0
  planned.slots.forEach((slot, index) => {
    const places = planned.plan.placements[index]
    const beatNotes = planned.notes[index]
    // Every beat gets an array as long as the string count (it may have changed).
    const next: (Note | null)[] = new Array(stringCount).fill(null)
    beatNotes.forEach((note, i) => {
      const place = places[i]
      if (place == null) {
        dropped += 1
        return
      }
      if (place.string !== note.string || place.fret !== note.fret) moved += 1
      const shift = place.fret - note.fret
      // Grace notes and trill partners keep their interval to the note.
      if (note.graceObj) {
        note.graceObj.fret = Math.max(0, note.graceObj.fret + shift)
        if (note.graceObj.string === note.string) note.graceObj.string = place.string
      }
      if (note.trill) note.trill.fret = Math.max(0, note.trill.fret + shift)
      // No node sounds its pitch any more: a fretted note at that pitch.
      if (naturalHarmonic(note) && !place.harmonic) delete note.artificialStyle
      note.string = place.string
      note.fret = place.fret
      next[place.string] = note
    })
    Song.measures[planned.trackId][slot.blockId][slot.voiceId][slot.beatId].notes = next
  })
  return { moved, dropped }
}

function summary(plans: Planned[], applied: { moved: number; dropped: number }[]): ArrangeResult {
  const merged = plans.map((one) => planSummary(one.plan))
  return {
    moved: applied.reduce((sum, one) => sum + one.moved, 0),
    dropped: applied.reduce((sum, one) => sum + one.dropped, 0),
    folded: plans.reduce((sum, one) => sum + one.folded, 0),
    highestFret: Math.max(0, ...merged.map((one) => one.highestFret)),
    shifts: merged.reduce((sum, one) => sum + one.shifts, 0),
    harmonics: plans.reduce((sum, one) => sum + lostHarmonics(one), 0),
  }
}

function lostHarmonics(planned: Planned): number {
  let lost = 0
  planned.beats.forEach((beat, b) =>
    beat.notes.forEach((note, i) => {
      const place = planned.plan.placements[b][i]
      if (note.harmonic && place != null && !place.harmonic) lost += 1
    }),
  )
  return lost
}

/** Plans every voice of a track: voice 1 first, the others around the strings it uses. */
function planTrack(
  trackId: number,
  instrument: FretInstrument,
  options: FingeringOptions & { semitones?: number },
  first = 0,
  last = Song.numMeasures - 1,
): Planned[] {
  const plans: Planned[] = []
  for (let voiceId = 0; voiceId < Song.numVoices; voiceId += 1) {
    const slots = voiceSlots(trackId, voiceId, first, last)
    const earlier = plans.map((planned) =>
      planned.slots.map((slot, index) => ({
        ...slot,
        strings: planned.plan.placements[index].flatMap((place) => (place != null ? [place.string] : [])),
      })),
    )
    const blocked = (slot: BeatSlot) => {
      const set = new Set<number>()
      for (const voice of earlier) {
        for (const other of voice) {
          if (other.blockId !== slot.blockId || other.end <= slot.start || other.start >= slot.end) continue
          for (const string of other.strings) set.add(string)
        }
      }
      return set
    }
    plans.push(planVoice(trackId, slots, instrument, { ...options, blocked }))
  }
  return plans
}

function allBlocks(): number[] {
  return Array.from({ length: Song.numMeasures }, (_, blockId) => blockId)
}

function refreshTrackView(trackId: number): void {
  refreshTrack(trackId)
  if (trackId === Song.currentTrackId) redrawTrack(Song.currentTrackId, Song.currentVoiceId)
  notifySongDataChanged()
}

// --- Another tuning or capo, same pitches -------------------------------------------------

export interface TuningChange {
  /** Open-string pitches, lowest string first; its length is the new string count. */
  tuning: number[]
  capo: number
}

/** What re-fretting the track for `change` would do, without changing anything. */
export function previewRetune(trackId: number, change: TuningChange): ArrangeResult {
  const plans = planTrack(trackId, instrumentOf(change.tuning, change.capo, trackId), {
    keepStrings: RETUNE_KEEP_STRINGS,
  })
  let moved = 0
  plans.forEach((planned) =>
    planned.notes.forEach((notes, index) =>
      notes.forEach((note, i) => {
        const place = planned.plan.placements[index][i]
        if (place != null && (place.string !== note.string || place.fret !== note.fret)) moved += 1
      }),
    ),
  )
  return summary(plans, [{ moved, dropped: plans.reduce((sum, one) => sum + one.plan.dropped, 0) }])
}

/**
 * Re-frets every note of the track for a new tuning and capo so it sounds as before, inside
 * the edit that is recording (the track settings dialog changes the tuning in the same step).
 */
export function refretTrackForTuning(trackId: number, change: TuningChange): ArrangeResult {
  let result: ArrangeResult = { moved: 0, folded: 0, dropped: 0, highestFret: 0, shifts: 0, harmonics: 0 }
  recordBarEdit('Change tuning', { trackId, blockIds: allBlocks() }, () => {
    const plans = planTrack(trackId, instrumentOf(change.tuning, change.capo, trackId), {
      keepStrings: RETUNE_KEEP_STRINGS,
    })
    const applied = plans.map((planned) => applyPlanned(planned, change.tuning.length))
    result = summary(plans, applied)
  })
  return result
}

function setTuning(track: Track, change: TuningChange): void {
  track.numStrings = change.tuning.length
  track.capo = change.capo
  track.strings.length = 0
  change.tuning.forEach((pitch, string) => {
    track.strings[string] = pitch
  })
}

/** Another tuning or capo for the track, every note re-fretted to keep its pitch: one undo step. */
export function retuneTrack(trackId: number, change: TuningChange): ArrangeResult | null {
  if (isDrumTrack(trackId)) return null
  let result: ArrangeResult | null = null
  editTransaction('Change tuning', () => {
    result = refretTrackForTuning(trackId, change)
    recordTrackEdit('Change tuning', trackId, () => setTuning(Song.tracks[trackId], change), refreshTrackView)
  })
  return result
}

// --- Same sound, other position ------------------------------------------------------------

export type PositionScope = 'selection' | 'track'

/** Bars and beats the position change works on: the selection (on its voice) or the whole track. */
function positionSlots(trackId: number, scope: PositionScope): { voiceId: number; slots: BeatSlot[] }[] {
  const range = orderedRange()
  if (scope === 'selection' && range != null && range[0].trackId === trackId) {
    const [start, end] = range
    const voiceId = start.voiceId
    const slots = voiceSlots(trackId, voiceId, start.blockId, end.blockId).filter(
      (slot) =>
        (slot.blockId > start.blockId || slot.beatId >= start.beatId) &&
        (slot.blockId < end.blockId || slot.beatId <= end.beatId),
    )
    return [{ voiceId, slots }]
  }
  return Array.from({ length: Song.numVoices }, (_, voiceId) => ({
    voiceId,
    slots: voiceSlots(trackId, voiceId, 0, Song.numMeasures - 1),
  }))
}

/** Notes tied into the first beat or out of the last one: they stay on their string. */
function boundaryTies(trackId: number, voiceId: number, slots: BeatSlot[]): Set<Note> {
  const pinned = new Set<Note>()
  if (slots.length === 0) return pinned
  for (const note of notesOf(slots[0].beat)) if (note.tied) pinned.add(note)
  const last = slots[slots.length - 1]
  const all = voiceSlots(trackId, voiceId, last.blockId, Math.min(Song.numMeasures - 1, last.blockId + 1))
  const after = all[all.findIndex((slot) => slot.beat === last.beat) + 1]
  if (after != null) {
    for (const note of notesOf(after.beat)) {
      const origin = last.beat.notes?.[note.string]
      if (note.tied && origin != null) pinned.add(origin)
    }
  }
  return pinned
}

/**
 * Moves the notes to other strings and frets with the same pitches: around `target` fret
 * ("riff to 7th position"), or (null) where the passage is easiest to play.
 */
export function moveToPosition(
  trackId: number,
  scope: PositionScope,
  target: number | null,
): ArrangeResult | null {
  if (isDrumTrack(trackId)) return null
  const instrument = currentInstrument(trackId)
  const parts = positionSlots(trackId, scope)
  const blockIds = [...new Set(parts.flatMap((part) => part.slots.map((slot) => slot.blockId)))]
  if (blockIds.length === 0) return null
  let result: ArrangeResult | null = null
  recordBarEdit(target == null ? 'Easiest position' : `Move to fret ${target}`, { trackId, blockIds }, () => {
    const plans: Planned[] = []
    const applied: { moved: number; dropped: number }[] = []
    const track = toRaw(Song.tracks[trackId])
    for (const { voiceId, slots } of parts) {
      // The other voices stay; their strings are taken while they sound.
      const others = Array.from({ length: Song.numVoices }, (_, v) => v)
        .filter((v) => v !== voiceId)
        .flatMap((v) => voiceSlots(trackId, v, blockIds[0], blockIds[blockIds.length - 1]))
      const planned = planVoice(trackId, slots, instrument, {
        target,
        keepStrings: 0.2,
        pinned: boundaryTies(trackId, voiceId, slots),
        blocked: (slot) => blockedBy(others, slot, (beat) => notesOf(beat).map((note) => note.string)),
      })
      plans.push(planned)
      applied.push(applyPlanned(planned, track.numStrings))
    }
    result = summary(plans, applied)
    return result.moved > 0
  })
  return result
}

// --- Easy version as a new track -----------------------------------------------------------

function sourceEvents(trackId: number, blockId: number): { events: SourceEvent[]; beats: Beat[] } {
  const track = toRaw(Song.tracks[trackId])
  const events: SourceEvent[] = []
  const beats: Beat[] = []
  for (let voiceId = 0; voiceId < Song.numVoices; voiceId += 1) {
    for (const slot of voiceSlots(trackId, voiceId, blockId, blockId)) {
      const notes = notesOf(slot.beat).filter((note) => !note.dead)
      beats.push(slot.beat)
      events.push({
        start: slot.start,
        length: slot.end - slot.start,
        pitches: notes.map((note) => pitchOf(note, track)),
        tied: notes.length > 0 && notes.every((note) => note.tied),
        source: beats.length - 1,
      })
    }
  }
  return { events, beats }
}

function easyBeat(stringCount: number, ticks: number, dotted: boolean, sources: Beat[]): Beat {
  const beat = Song.defaultMeasure()
  beat.duration = Duration.typeToString(ticks)
  beat.dotted = dotted
  beat.notes = new Array(stringCount).fill(null)
  const chord = sources.find((one) => one.chord != null)?.chord
  if (chord) beat.chord = cloneData(toRaw(chord))
  const text = sources.find((one) => one.text)?.text
  if (text) beat.text = text
  const lyrics = sources.find((one) => one.lyrics != null)?.lyrics
  if (lyrics) beat.lyrics = [...lyrics]
  return beat
}

/** The track's easy version as a new track after the last one, shown afterwards: one undo step. */
export function addEasyVersion(trackId: number, options: EasyOptions): number | null {
  if (isDrumTrack(trackId)) return null
  const track = toRaw(Song.tracks[trackId])
  const stringCount = track.numStrings
  const bars: Beat[][] = []
  const pitches: number[][] = []
  for (let blockId = 0; blockId < Song.numMeasures; blockId += 1) {
    const { events, beats } = sourceEvents(trackId, blockId)
    const barTicks = Duration.getDurationOfBar(Song.measureMeta[blockId])
    const simplified = simplifyBar(events, barTicks, options)
    bars.push(
      simplified.map((one) => {
        pitches.push(one.pitches)
        const beat = easyBeat(
          stringCount,
          one.ticks,
          one.dotted,
          one.sources.map((i) => beats[i]),
        )
        if (one.pitches.length === 0) beat.duration = `${beat.duration}r` as Beat['duration']
        return beat
      }),
    )
  }
  // Fingered for a beginner: open strings and the first frets.
  const instrument = currentInstrument(trackId)
  const flat = bars.flat()
  const plan = planFingering(
    pitches.map((list) => ({ notes: list.map((pitch) => ({ pitch: foldIntoRange(pitch, instrument) })) })),
    instrument,
    { easy: true },
  )
  flat.forEach((beat, index) => {
    plan.placements[index].forEach((place) => {
      if (place == null) return
      beat.notes[place.string] = {
        ...Song.defaultNote(),
        string: place.string,
        fret: place.fret,
        velocity: 95,
      }
    })
    if (beat.notes.every((note) => note == null) && !beat.duration.endsWith('r'))
      beat.duration = `${beat.duration}r` as Beat['duration']
  })

  const [channel] = freeChannels()
  const easyTrack: Track = {
    ...cloneData(track),
    name: `${track.name || 'Track'} (easy)`,
    channel: { index: channel, effectChannel: channel },
    primaryChannel: channel,
  }
  delete easyTrack.eq
  delete easyTrack.compressor
  const rest = (): Beat[] => {
    const beat = Song.defaultMeasure()
    beat.duration = 'wr' as Beat['duration']
    beat.notes = new Array(stringCount).fill(null)
    beat.empty = true
    return [beat]
  }
  const measures = bars.map((voice) => [voice, ...Array.from({ length: Song.numVoices - 1 }, rest)])
  const chords = new Map<string, Chord>(
    [...(toRaw(Song.chordsMap[trackId]) ?? new Map<string, Chord>())].map(([name, chord]) => [
      name,
      cloneData(chord),
    ]),
  )
  const newTrackId = Song.tracks.length
  editTransaction('Easy version', () => {
    executeCommand(
      addTracksCommand(
        'Easy version',
        { tracks: [easyTrack], measures: [measures], chords: [chords] },
        newTrackId,
      ),
    )
  })
  switchTrack(newTrackId, 0, true)
  return newTrackId
}

// --- The song in another key ---------------------------------------------------------------

export interface SongTransposeOptions {
  semitones: number
  /** New capo per track id (guitars that keep their chord shapes); others keep theirs. */
  capos?: Record<number, number>
}

/** Every chord name of the song, once per occurrence, in order: the chord line, else a track's (the shown one first). */
export function songChordNames(): string[] {
  if (hasChordLine(Song.measureMeta)) return chordNamesPerBar(Song.measureMeta).flat()
  const order = [Song.currentTrackId, ...Song.tracks.map((_, trackId) => trackId)]
  for (const trackId of order) {
    const names = toRaw(Song.measures[trackId] ?? []).flatMap((voices) =>
      (voices?.[0] ?? []).flatMap((beat) => (beat?.chord?.name ? [beat.chord.name] : [])),
    )
    if (names.length > 0) return names
  }
  return []
}

/** The song's first key signature (fifths) and mode. */
export function songKey(): { fifths: number; minor: boolean } {
  const meta = Song.measureMeta[0]
  return { fifths: meta?.keySignature ?? 0, minor: meta?.keyMinor ?? false }
}

function transposedChord(chord: Chord, semitones: number, fretShift: number, flats: boolean): Chord {
  const moved = cloneData(toRaw(chord))
  moved.name = transposeChordName(chord.name, semitones, flats)
  if (chord.chordRoot) moved.chordRoot = transposeChordName(chord.chordRoot, semitones, flats)
  if (fretShift !== 0 && Array.isArray(chord.frets)) {
    const played = (fret: number | null) => fret != null && fret >= 0
    // A shape that would go below the nut keeps only its name.
    const fits = chord.frets.every((fret) => !played(fret) || fret + fretShift >= 0)
    moved.frets = chord.frets.map((fret) => (!played(fret) ? fret : fits ? fret + fretShift : -1))
  }
  return moved
}

function chordLibraryCommand(before: Map<string, Chord>[], after: Map<string, Chord>[]): EditCommand {
  const restore = (maps: Map<string, Chord>[]) => {
    maps.forEach((map, trackId) => {
      Song.chordsMap[trackId] = new Map([...map].map(([name, chord]) => [name, cloneData(chord)]))
    })
  }
  return {
    label: 'Transpose song',
    apply: () => restore(after),
    invert: () => restore(before),
    afterChange: requestFullRender,
  }
}

/** How far a track's chord diagrams move: the key change less what the new capo takes. */
function diagramShift(trackId: number, options: SongTransposeOptions): number {
  const track = Song.tracks[trackId]
  return options.semitones - ((options.capos?.[trackId] ?? track.capo) - track.capo)
}

/** One track's notes and chord names in the new key (inside the song's bar edit). */
function transposeTrack(
  trackId: number,
  options: SongTransposeOptions,
  flats: boolean,
  into: Planned[],
): number {
  const track = toRaw(Song.tracks[trackId])
  const capo = options.capos?.[trackId] ?? track.capo
  const instrument = instrumentOf(track.strings.slice(0, track.numStrings), capo, trackId)
  let moved = 0
  for (const planned of planTrack(trackId, instrument, {
    keepStrings: RETUNE_KEEP_STRINGS,
    semitones: options.semitones,
  })) {
    into.push(planned)
    moved += applyPlanned(planned, track.numStrings).moved
  }
  const shift = diagramShift(trackId, options)
  for (const beat of Song.measures[trackId].flat(2)) {
    if (beat?.chord) beat.chord = transposedChord(beat.chord, options.semitones, shift, flats)
  }
  return moved
}

/**
 * The whole song up or down by `semitones`: notes keep their sound shape where they can (a
 * guitar with a new capo keeps its frets), chord names and key signatures move along.
 */
export function transposeSong(options: SongTransposeOptions): ArrangeResult {
  const { semitones } = options
  const flats = transposeKeyFifths(songKey().fifths, semitones) < 0
  const plans: Planned[] = []
  let moved = 0
  editTransaction('Transpose song', () => {
    recordBarEdit(
      'Transpose song',
      { trackId: Song.currentTrackId, blockIds: allBlocks(), allTracks: true },
      () => {
        for (let trackId = 0; trackId < Song.tracks.length; trackId += 1) {
          if (!isDrumTrack(trackId)) moved += transposeTrack(trackId, options, flats, plans)
        }
        for (const meta of Song.measureMeta) {
          if (meta == null) continue
          meta.keySignature = transposeKeyFifths(meta.keySignature ?? 0, semitones)
          // the song's chord line (Big win 53)
          for (const entry of meta.chords ?? []) entry.name = transposeChordName(entry.name, semitones, flats)
        }
      },
    )
    const before = Song.chordsMap.map((map) => new Map(toRaw(map) ?? []))
    const after = before.map((map, trackId) => {
      const chords = [...map.values()].map((chord) =>
        transposedChord(chord, semitones, diagramShift(trackId, options), flats),
      )
      return new Map(chords.map((chord) => [chord.name, chord] as [string, Chord]))
    })
    executeCommand(chordLibraryCommand(before, after))
    for (const [id, capo] of Object.entries(options.capos ?? {})) {
      const trackId = Number(id)
      recordTrackEdit('Transpose song', trackId, () => (Song.tracks[trackId].capo = capo), refreshTrackView)
    }
  })
  const dropped = plans.reduce((sum, one) => sum + one.plan.dropped, 0)
  return summary(plans, [{ moved, dropped }])
}

/** One line for the user about what an arrange command did. */
export function describeResult(result: ArrangeResult): string {
  const parts = [`${result.moved} note${result.moved === 1 ? '' : 's'} moved`]
  if (result.highestFret > 0) parts.push(`highest fret ${result.highestFret}`)
  if (result.folded > 0) parts.push(`${result.folded} moved an octave to fit`)
  if (result.dropped > 0) parts.push(`${result.dropped} left out (no string free)`)
  if (result.harmonics > 0) parts.push(`${result.harmonics} natural harmonics now fretted (no node for them)`)
  return parts.join(', ')
}

/** Shows `describeResult` as a banner (an error banner when notes were left out). */
export function reportResult(prefix: string, result: ArrangeResult): void {
  showNotification(`${prefix}: ${describeResult(result)}.`, result.dropped > 0 ? 'error' : 'info')
}
