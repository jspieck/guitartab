import Song, { type Beat, type Note, type Track } from '../../stores/song'
import Settings from '../../stores/settingsState'
import Duration from '../../utils/duration'
import { soundingProgram } from '../audio/ampModel'
import { type Articulation, isFretted } from '../audio/articulation'
import { samplePlayer, type SamplePlayer } from '../audio/samplePlayer'
import { chordSpread, lateness, metricWeight, strumWeight } from './humanFeel'
import { nextBeatRef, ticksBefore } from './songCursor'
import { spw } from './tempo'
import { isBarMuted } from '../../utils/mutedBars'
import { listeningHooks } from '../../stores/listeningMarksState'

/**
 * How a scheduled beat sounds: which of its notes play (mute/solo, ties), how long (a tie
 * chain into the following beats adds their lengths), strums, grace notes, tremolo picking,
 * legato and let ring, and a player's small unevenness (`humanFeel.ts`), handed to the sample
 * player with their start on the audio clock.
 */

/** A beat in a voice; `sequenceIndex` places it in the scheduler's bar sequence (or a render's bar list). */
export interface BeatRef {
  blockId: number
  beatId: number
  sequenceIndex?: number
}

/** Where and how a beat plays: the live sample player, or an audio render's. */
export interface PlayTarget {
  player: SamplePlayer
  /** seconds per whole note (tempo and practice speed): strums, grace notes, ties */
  secondsPerWhole: number
  /** the beat played after `ref` in this voice, for tie chains (null: none); default: bar order */
  after?: (ref: BeatRef) => BeatRef | null
}

/** A tie chain longer than this many beats stops growing (a malformed song or a loop of ties). */
const MAX_TIE_CHAIN = 64

function isAudible(trackId: number, blockId: number): boolean {
  if (isBarMuted(Song.tracks[trackId], blockId)) return false
  const instruments = Song.playBackInstrument
  const anySolo = instruments.some((instrument) => instrument.solo)
  const own = instruments[trackId]
  // (the track a player plays along on is left out: listeningHooks.mutedTrack)
  return !own.mute && (!anySolo || own.solo) && own.volume >= 5 && trackId !== listeningHooks.mutedTrack
}

const ACCENT = 1.25
const HEAVY_ACCENT = 1.5

/**
 * Ghost notes play softer (only themselves, not the other notes of the chord); the sample
 * player also makes them short and percussive (`ghostShape`), which is what keeps them audible.
 * Accented notes stand out.
 */
function volumeOf(note: Note): number {
  if (note.ghost) return 0.6
  if (note.heavyAccentuated) return HEAVY_ACCENT
  return note.accentuated ? ACCENT : 1.0
}

/** What is tied over from a bar the track is muted in starts here. */
const startsAfterMute = (track: Track, { blockId, beatId }: BeatRef) =>
  beatId === 0 && isBarMuted(track, blockId - 1)

/** The beat before `ref` in bar order, or null at the song start. */
function beatBefore(trackId: number, voiceId: number, ref: BeatRef): Beat | null {
  if (ref.beatId > 0) return beatAt(trackId, voiceId, { ...ref, beatId: ref.beatId - 1 })
  const previous = Song.measures[trackId][ref.blockId - 1]?.[voiceId]
  return previous?.[previous.length - 1] ?? null
}

/** Whether the string already sounds as the note starts: hammered, pulled off, slid into, tapped. */
function legatoOf(note: Note, before: Note | null | undefined): Articulation {
  const moved = before != null && before.fret !== note.fret
  const slid = moved && before.slide
  return { legato: note.tap || slid || (moved && before.pullDown), slid }
}

/**
 * How long a let-ring note rings: until its string is played again, the chord changes or the
 * bar ends (a tie chain keeps its length).
 */
function ringLength(
  trackId: number,
  voiceId: number,
  string: number,
  ref: BeatRef,
  duration: number,
  length: number,
  next: BeatRef | null,
  target: PlayTarget,
  after: (ref: BeatRef) => BeatRef | null,
): number {
  let ring = duration
  let at = next
  for (let step = 0; step < MAX_TIE_CHAIN && at != null; step += 1) {
    if (at.blockId !== ref.blockId || at.beatId <= ref.beatId) break
    const beat = beatAt(trackId, voiceId, at)
    if (beat == null || beat.chord || (beat.notes[string] != null && !beat.notes[string]?.tied)) break
    ring += (Duration.getDurationOfNote(beat, false) / 64) * target.secondsPerWhole
    at = after(at)
  }
  return Math.max(ring, length)
}

/** The effects of a grace note that slides into its note. */
const SLIDING = { slide: true } as Note
/** Tremolo picking faster than this (seconds) can't be told apart from a single note. */
const MIN_PICK_STEP = 0.02
const UPSTROKE = 0.86

/** How much later (seconds) a written strum reaches a string. */
function strumDelay(trackId: number, string: number, beat: Beat, secondsPerWhole: number): number {
  const stroke = beat.effects?.stroke
  if (string === -1 || stroke == null) return 0
  // strokeLength is 128 for 1/128 and 8 for an eighth; spread over the strings
  const delay = (1 / stroke.strokeLength / (2 * 6)) * secondsPerWhole
  // Strings are stored lowest first: a down strum reaches string 0 first, an up strum last.
  return delay * (stroke.strokeType === 'down' ? string : Song.tracks[trackId].numStrings - 1 - string)
}

/** Seconds between the strokes of a tremolo-picked note; 0 when it is picked once. */
function pickStep(note: Note, duration: number, secondsPerWhole: number): number {
  if (!note.tremoloPicking) return 0
  const step = (Duration.getDurationOfType(note.tremoloPickingLength) / 64) * secondsPerWhole
  return step > MIN_PICK_STEP && step < duration ? step : 0
}

/** One note of a beat, at `start` (audio clock) for `duration` seconds; `nextBeat` is the beat played after it. */
function playNote(
  target: PlayTarget,
  trackId: number,
  voiceId: number,
  string: number,
  beat: Beat,
  note: Note,
  startIn: number,
  durationIn: number,
  volume: number,
  nextBeat: Beat | null,
  articulation: Articulation,
): void {
  const { player, secondsPerWhole } = target
  const delay = strumDelay(trackId, string, beat, secondsPerWhole)
  const start = startIn + delay
  const duration = durationIn - delay

  // where a slide goes
  const nextFret = nextBeat?.notes?.[string]?.fret ?? null
  const instr = Song.playBackInstrument[trackId].instrument
  const { fret } = note
  const play = (
    playFret: number,
    at: number,
    length: number,
    effects: Note | null,
    level = 1,
    how = articulation,
    slideTo = nextFret,
  ) => {
    const loudness = volume * level
    player.playFret(
      trackId,
      voiceId,
      string,
      playFret,
      loudness,
      at,
      length,
      beat,
      effects,
      instr,
      slideTo,
      true,
      how,
    )
  }
  if (instr === 'drums') {
    player.playFret(trackId, voiceId, 0, fret, volume, start, duration, beat, note, instr, nextFret)
    return
  }
  const step = pickStep(note, duration, secondsPerWhole)
  if (step > 0) {
    // picked again and again, the upstrokes lighter
    const count = Math.round(duration / step)
    for (let i = 0; i < count; i += 1) {
      play(fret, start + i * step, duration / count, note, i % 2 === 0 ? 1 : UPSTROKE, {})
    }
    return
  }
  const grace = note.graceObj
  if (grace == null) {
    play(fret, start, duration, note)
    return
  }
  // the grace note sounds for its own length, then the note itself with its effects
  const graceLength = (Duration.getDurationOfType(grace.duration) / 64) * secondsPerWhole
  const slides = grace.transition === 'slide' || grace.transition === 'bending'
  play(grace.fret, start, graceLength, slides ? SLIDING : null, 1, {}, slides ? fret : null)
  const legato = slides || grace.transition === 'hammer'
  play(fret, start + graceLength, duration, note, 1, { ...articulation, legato, slid: slides })
}

function beatAt(trackId: number, voiceId: number, ref: BeatRef | null): Beat | null {
  if (ref == null) return null
  return Song.measures[trackId][ref.blockId]?.[voiceId]?.[ref.beatId] ?? null
}

/**
 * How long a note on `string` sounds when the beats after it tie it on: its own `duration`
 * plus every following beat whose note on that string is tied, across bars and in playing
 * order (`after`). Stops at the first beat without a tied note there, and at a muted bar.
 */
export function tiedLength(
  trackId: number,
  voiceId: number,
  string: number,
  duration: number,
  next: BeatRef | null,
  target: PlayTarget,
  after: (ref: BeatRef) => BeatRef | null,
): number {
  let length = duration
  let ref = next
  let beat = beatAt(trackId, voiceId, ref)
  for (let step = 0; step < MAX_TIE_CHAIN && ref != null && beat?.notes[string]?.tied; step += 1) {
    if (isBarMuted(Song.tracks[trackId], ref.blockId)) break
    length += (Duration.getDurationOfNote(beat, false) / 64) * target.secondsPerWhole
    ref = after(ref)
    beat = beatAt(trackId, voiceId, ref)
  }
  return length
}

const EVEN = { late: 0, level: 1 }

/**
 * How late and how loud each string of a beat comes with `Settings.humanFeel` on: the beat's
 * place in the bar, the strings one after the other, a strum's weight. Off: exactly as written.
 */
function feelOf(
  trackId: number,
  voiceId: number,
  ref: BeatRef,
  beat: Beat,
): (string: number) => { late: number; level: number } {
  if (!Settings.humanFeel) return () => EVEN
  const { blockId, beatId } = ref
  const program = soundingProgram(trackId)
  const drums = Song.playBackInstrument[trackId].instrument === 'drums'
  const { numerator, denominator } = Song.measureMeta[blockId]
  const weight = metricWeight(
    ticksBefore(Song, trackId, blockId, voiceId, beatId),
    numerator,
    denominator,
    drums,
  )
  const seed = [trackId, blockId, beatId, ref.sequenceIndex ?? 0]
  const late = lateness(drums, ...seed)
  const strings = Array.from(beat.notes, (note, string) => (note == null ? -1 : string)).filter((s) => s >= 0)
  const stroke = beat.effects?.stroke
  return (string) => {
    // a drummer's hands and feet land together, each hit weighs the same
    if (drums) return { late, level: weight }
    const order = strings.indexOf(string)
    if (stroke == null) {
      const spread = chordSpread(order, strings.length, isFretted(program), ...seed, string)
      return { late: late + spread, level: weight }
    }
    const up = stroke.strokeType === 'up'
    const met = up ? strings.length - 1 - order : order
    return { late, level: weight * strumWeight(met, strings.length, up) }
  }
}

/** An object, so tests can spy on what gets scheduled. */
export const notePlayback = {
  /**
   * Plays the notes of a beat at `start` (audio clock) for `duration` seconds. `following` is
   * the beat played after it (after a repeat or D.S. not the next one in the bar order; null
   * when none follows); without it, the next beat in bar order. `target` is where it plays
   * (default: the app's sample player at the song's tempo now).
   */
  playBeat(
    trackId: number,
    blockId: number,
    voiceId: number,
    beatId: number,
    duration: number,
    start: number,
    beat: Beat,
    following?: BeatRef | null,
    target: PlayTarget = { player: samplePlayer, secondsPerWhole: spw(Song.bpm) },
  ): void {
    const track = Song.tracks[trackId]
    if (!isAudible(trackId, blockId)) return
    const chord = beat.notes
    const next = following === undefined ? nextBeatRef(Song, trackId, blockId, voiceId, beatId) : following
    const nextBeat = beatAt(trackId, voiceId, next)
    const after =
      target.after ?? ((ref: BeatRef) => nextBeatRef(Song, trackId, ref.blockId, voiceId, ref.beatId))

    const ref = { blockId, beatId, sequenceIndex: following?.sequenceIndex }
    const before = beatBefore(trackId, voiceId, ref)
    const feel = feelOf(trackId, voiceId, ref, beat)

    target.player.beatStart = start
    try {
      for (let string = 0; string < Song.tracks[trackId].numStrings; string += 1) {
        const note = chord[string]
        if (note == null || (note.tied && !startsAfterMute(track, ref))) continue
        const length = tiedLength(trackId, voiceId, string, duration, next, target, after)
        const articulation = legatoOf(note, before?.notes[string])
        if (note.letRing || Song.tracks[trackId].letItRing) {
          articulation.ring = ringLength(trackId, voiceId, string, ref, duration, length, next, target, after)
        }
        const { late, level } = feel(string)
        const volume = volumeOf(note) * level
        playNote(
          target,
          trackId,
          voiceId,
          string,
          beat,
          note,
          start + late,
          length,
          volume,
          nextBeat,
          articulation,
        )
      }
      // notes recorded from MIDI that fit no string
      for (const note of beat.otherNotes ?? []) {
        target.player.playPitch(trackId, voiceId, note.height, volumeOf(note), start, duration, beat, note)
      }
    } finally {
      target.player.beatStart = null
    }
  },
}
