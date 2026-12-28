import type { Beat, Note, TremoloBar } from '../../stores/song'
import { BEND_VALUE_PER_SEMITONE, makeBend } from './audioModulation'
import type { SynthNote } from './soundFont/synth'

/**
 * How playing techniques change a note's sound, for the notes `samplePlayer` builds: palm
 * mutes, harmonics and swells as shapes all voices pass; slides, trills, vibrato and the
 * whammy bar on a voice's pitch. Bends, slides and trills move `playbackRate`; vibrato and
 * the bar are added on `detune`, so a bent note can also have vibrato.
 */

/** What the notes around a note make of it (`notePlayback` knows them). */
export interface Articulation {
  /** hammered, pulled off or slid into: the string already sounds, there is no pick attack */
  legato?: boolean
  /** the legato note is slid into: nothing strikes the string at all */
  slid?: boolean
  /** let ring: how long the string really sounds (seconds); the effects keep the written length */
  ring?: number
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))
const frequencyOf = (key: number) => 440 * 2 ** ((key - 69) / 12)

/** Guitars and basses (GM 24–39) and the plucked, fretted world instruments (104–106). */
export function isFretted(program: number): boolean {
  return (program >= 24 && program <= 39) || (program >= 104 && program <= 106)
}

const FRETLESS_BASS = 35

// ---------------------------------------------------------------------------
// Shapes: a gain (and filter) between a note's voices and its output

/** The side of the hand on the bridge: overtones die at once, the rest within a third of a second. */
const PALM = { level: 1.3, decay: 0.13, darken: 0.05 }

export function palmMuteShape(
  context: BaseAudioContext,
  output: AudioNode,
  key: number,
  start: number,
): GainNode {
  const shape = context.createGain()
  shape.gain.setValueAtTime(PALM.level, start)
  shape.gain.setTargetAtTime(0, start + 0.03, PALM.decay)
  const lowpass = context.createBiquadFilter()
  lowpass.type = 'lowpass'
  const pitch = frequencyOf(key)
  lowpass.frequency.setValueAtTime(clamp(pitch * 12, 900, 3500), start)
  lowpass.frequency.setTargetAtTime(clamp(pitch * 4, 400, 1600), start, PALM.darken)
  shape.connect(lowpass).connect(output)
  return shape
}

/** A harmonic has few overtones: close to a pure tone, a little softer than a fretted note. */
export function harmonicShape(context: BaseAudioContext, output: AudioNode, key: number): GainNode {
  const shape = context.createGain()
  shape.gain.value = 0.85
  const lowpass = context.createBiquadFilter()
  lowpass.type = 'lowpass'
  lowpass.frequency.value = clamp(frequencyOf(key) * 2.5, 900, 6000)
  shape.connect(lowpass).connect(output)
  return shape
}

/** Volume swell: picked with the volume knob closed, opened over most of the note. */
export function swellShape(
  context: BaseAudioContext,
  output: AudioNode,
  start: number,
  duration: number,
): GainNode {
  const shape = context.createGain()
  shape.gain.setValueAtTime(0, start)
  shape.gain.linearRampToValueAtTime(1, start + duration * 0.7)
  shape.connect(output)
  return shape
}

/** Seconds of the sample a legato note skips (the pick), and the soft attack it gets instead. */
const PICK_NOISE = 0.03
const LEGATO_ATTACK = 0.012
/** A hammered or pulled string is quieter than a picked one, one slid into quieter still. */
export function legatoLevel(slid = false): number {
  return slid ? 0.55 : 0.8
}

/** The voice without its pick attack. */
export function legatoVoice(voice: SynthNote): SynthNote {
  return { ...voice, volAttack: Math.max(voice.volAttack, LEGATO_ATTACK) }
}

/** Where in the sample a legato note starts (seconds of the buffer, before its loop). */
export function legatoOffset(voice: SynthNote): number {
  const limit = voice.loop ? voice.loopStart : voice.buffer.duration
  return Math.min(PICK_NOISE * voice.playBackRate, limit / 4)
}

// ---------------------------------------------------------------------------
// Pitch

/** A slide takes about this long per fret, at most half the note. */
const SLIDE_PER_FRET = 0.028
const SLIDE_TIME = { min: 0.05, max: 0.28 }

/** Slides to the next note at the end of this one; over frets the pitch climbs in semitones. */
function slide(rate: AudioParam, frets: number, stepped: boolean, start: number, duration: number): void {
  const base = rate.value
  const steps = Math.abs(frets)
  if (steps === 0) return
  const time = Math.min(duration / 2, clamp(steps * SLIDE_PER_FRET, SLIDE_TIME.min, SLIDE_TIME.max))
  const from = start + duration - time
  rate.setValueAtTime(base, from)
  if (!stepped) {
    rate.exponentialRampToValueAtTime(base * 2 ** (frets / 12), from + time)
    return
  }
  for (let i = 1; i <= steps; i += 1) {
    rate.setValueAtTime(base * 2 ** ((Math.sign(frets) * i) / 12), from + (time * i) / (steps + 1))
  }
}

/** Notes per second of a trill: sixteenths at the tempo, within what a hand can do. */
const TRILL_SPEED = { min: 8, max: 15 }

/** Hammers on and pulls off between the note and the trill's fret, starting on the note. */
function trill(rate: AudioParam, frets: number, start: number, duration: number, bpm: number): void {
  const base = rate.value
  const step = 1 / clamp((bpm / 60) * 4, TRILL_SPEED.min, TRILL_SPEED.max)
  const count = Math.floor(duration / step + 1e-6)
  for (let i = 1; i < count; i += 1) {
    rate.setValueAtTime(base * (i % 2 === 1 ? 2 ** (frets / 12) : 1), start + i * step)
  }
}

/** A finger's vibrato: it sets in after the note has spoken, and grows. */
const VIBRATO = { rate: 5.4, cents: 28, wideCents: 60, grow: 0.18 }

function vibrato(
  context: BaseAudioContext,
  detune: AudioParam,
  cents: number,
  start: number,
  duration: number,
): void {
  const onset = start + Math.min(0.2, duration * 0.3)
  const end = start + duration
  const oscillator = context.createOscillator()
  oscillator.frequency.value = VIBRATO.rate
  const depth = context.createGain()
  depth.gain.setValueAtTime(0, onset)
  depth.gain.linearRampToValueAtTime(cents, Math.min(end, onset + VIBRATO.grow))
  oscillator.connect(depth).connect(detune)
  oscillator.start(onset)
  oscillator.stop(end)
}

/** The whammy bar's curve (positions 0–60 over the beat, 50 per semitone as bends). */
function whammyBar(
  context: BaseAudioContext,
  detune: AudioParam,
  points: TremoloBar,
  start: number,
  duration: number,
): void {
  if (!points.some((point) => point.value !== 0)) return
  const cents = (value: number) => (value / BEND_VALUE_PER_SEMITONE) * 100
  const at = (position: number) => start + duration * (Math.min(60, position) / 60)
  const bar = context.createConstantSource()
  bar.offset.setValueAtTime(cents(points[0].value), at(points[0].position))
  for (const point of points.slice(1)) {
    bar.offset.linearRampToValueAtTime(cents(point.value), at(point.position))
  }
  bar.connect(detune)
  bar.start(start)
  // the string keeps the bar's pitch while it fades out
  bar.stop(start + duration + 2)
}

export interface PitchContext {
  /** frets to the next note on the string, for a slide (null: none follows) */
  slideFrets: number | null
  /** fretted at this fret; a trill names the fret it goes to */
  fret: number
  program: number
  bpm: number
  start: number
  /** the note's written length (seconds) */
  duration: number
}

/** The note's pitch effects on one of its voices. */
export function applyPitchEffects(
  context: BaseAudioContext,
  source: AudioBufferSourceNode,
  note: Note,
  beat: Beat,
  { slideFrets, fret, program, bpm, start, duration }: PitchContext,
): void {
  const rate = source.playbackRate
  if (note.trill != null) trill(rate, note.trill.fret - fret, start, duration, bpm)
  else if (note.bendObj != null) makeBend(note.bendObj, source, duration, start, rate.value)
  else if (note.slide && slideFrets != null)
    slide(rate, slideFrets, isFretted(program) && program !== FRETLESS_BASS, start, duration)
  if (note.vibrato || beat.effects?.vibrato)
    vibrato(context, source.detune, note.vibrato ? VIBRATO.cents : VIBRATO.wideCents, start, duration)
  if (beat.effects?.tremoloBar) whammyBar(context, source.detune, beat.effects.tremoloBar, start, duration)
}
