import type { Beat, Chord, Note, Track } from '../../stores/song'
import type { GpifSong } from '../import/songData'
import type { NoteLengthCode } from '../../types/tab'
import {
  assembleSong,
  BASS,
  beat,
  d,
  DRUM_SLOTS,
  type DrumHit,
  effects,
  GUITAR,
  type NoteSpec,
  plainBars,
  track,
} from '../../data/songBuilder'
import { keyOfChord, type ParsedChord, type ProgressionBar } from './chordProgression'
import {
  DRUMS,
  type DrumName,
  jamStyle,
  type JamStyle,
  type JamStyleId,
  type Meter,
  METERS,
  type MeterInfo,
  type StylePatterns,
  steps as patternSteps,
} from './jamStyles'
import { builtInVoicing, chordDiagram, libraryVoicing, playedStrings, type Voicing } from './voicings'

/**
 * Backing tracks from a chord progression (audit Big win 39). Pure: progression, style, time
 * signature and tempo in, song data out (`GpifSong`, the shape the demo and the example songs
 * are built in), so a new song loads through `loadBuiltSong` and added tracks are plain data.
 *
 * Every bar is the style's step pattern for the bar's chords; on top of that a small drum fill
 * ends every 4-bar phrase and a bigger one every 8 bars and the last bar of the progression, a
 * crash marks bar 1 and every phrase start after a fill, and an ending bar (the first chord,
 * let ring) follows the progression.
 */

export type JamPart = 'guitar' | 'keys' | 'bass' | 'drums'
export const JAM_PARTS: readonly JamPart[] = ['guitar', 'keys', 'bass', 'drums']

export interface JamOptions {
  bars: ProgressionBar[]
  meter: Meter
  tempo: number
  style: JamStyleId
  parts: Record<JamPart, boolean>
  /** Chords of the song to take shapes from (by name). */
  library?: Map<string, Chord>
  /** At least this many bars: the progression repeats (adding tracks to a longer song). */
  minBars?: number
  /** An ending bar after the progression (default true). */
  ending?: boolean
  /** MIDI channel per pitched part (default guitar 0, keys 1, bass 2; drums are always 9). */
  channels?: Partial<Record<Exclude<JamPart, 'drums'>, number>>
  title?: string
}

export interface JamResult {
  song: GpifSong
  /** Bars of the progression (the loop); the ending bar, if any, comes after them. */
  progressionBars: number
}

const TICKS: Record<string, number> = { w: 64, h: 32, q: 16, e: 8, s: 4, t: 2 }
const PIECES: { code: NoteLengthCode; dotted: boolean; ticks: number }[] = (
  ['w', 'h', 'q', 'e', 's', 't'] as const
)
  .flatMap((code) => [
    { code, dotted: true, ticks: TICKS[code] * 1.5 },
    { code, dotted: false, ticks: TICKS[code] },
  ])
  .sort((a, b) => b.ticks - a.ticks)

/** Note values that add up to `ticks` (longest first). */
export function splitTicks(ticks: number): { code: NoteLengthCode; dotted: boolean }[] {
  const result: { code: NoteLengthCode; dotted: boolean }[] = []
  let left = ticks
  while (left > 0) {
    const piece = PIECES.find((candidate) => candidate.ticks <= left + 1e-9)
    if (piece == null) break
    result.push({ code: piece.code, dotted: piece.dotted })
    left -= piece.ticks
  }
  return result
}

/** Rests filling `ticks` on a track with `stringCount` strings. */
export function restBeats(ticks: number, stringCount: number): Beat[] {
  return splitTicks(ticks).map(({ code, dotted }) => beat(code, stringCount, [], dotted ? { dotted } : {}))
}

/** Why a progression can't be played in a time signature (chords that don't split the bar). */
export function jamProblems(bars: ProgressionBar[], meter: Meter): string[] {
  const info = METERS[meter]
  const beats = info.steps / info.beatSteps
  const fits = [1, 2, 3, 4].filter((count) => beats % count === 0)
  const problems: string[] = []
  bars.forEach((chords, index) => {
    if (!fits.includes(chords.length)) {
      problems.push(
        `Bar ${index + 1} has ${chords.length} chords; a ${meter} bar splits into ${fits.join(', ')}.`,
      )
    }
  })
  return problems
}

interface Slot {
  chord: ParsedChord
  start: number
  end: number
  /** Show the chord name here (it changed, or it is the first bar). */
  showName: boolean
  /** The chord of the slot after this one (the progression loops). */
  next: ParsedChord
  /** The chord diagram shown with the name. */
  diagram?: Chord
}

interface BarPlan {
  slots: Slot[]
  /** Bars of the same single chord before this one (walking patterns take turns). */
  barsIntoChord: number
  fill: 'none' | 'small' | 'big'
  crash: boolean
  /** Every second bar, where the drums take their variation. */
  turn: boolean
}

function planBars(bars: ProgressionBar[], count: number, info: MeterInfo): BarPlan[] {
  const length = bars.length
  const chordsOf = (index: number) => bars[index % length]
  const plans: BarPlan[] = []
  let previous: ParsedChord | null = null
  let runLength = 0
  for (let i = 0; i < count; i += 1) {
    const chords = chordsOf(i)
    const slotSteps = info.steps / chords.length
    const nextBar = chordsOf(i + 1 === count ? 0 : i + 1)
    const slots = chords.map((chord, k) => {
      const slot: Slot = {
        chord,
        start: k * slotSteps,
        end: (k + 1) * slotSteps,
        showName: previous == null || previous.name !== chord.name || (i === 0 && k === 0),
        next: k + 1 < chords.length ? chords[k + 1] : nextBar[0],
      }
      previous = chord
      return slot
    })
    const same =
      i > 0 &&
      chords.length === 1 &&
      chordsOf(i - 1).length === 1 &&
      chordsOf(i - 1)[0].name === chords[0].name
    runLength = same ? runLength + 1 : 0
    const position = i + 1
    const last = i === count - 1
    const fill = last || position % 8 === 0 ? 'big' : position % 4 === 0 ? 'small' : 'none'
    // Bar 1 and every phrase start after a fill.
    plans.push({ slots, barsIntoChord: runLength, fill, crash: i % 4 === 0, turn: i % 2 === 1 })
  }
  return plans
}

const slotAt = (slots: Slot[], step: number): Slot =>
  slots.find((slot) => step >= slot.start && step < slot.end) ?? slots[slots.length - 1]

interface StepEvent {
  start: number
  length: number
  /** Null for a rest. */
  symbol: string | null
}

/** Events of a pitched pattern: holds extend, chord changes cut and strike again. */
function pitchedEvents(pattern: string, slots: Slot[]): StepEvent[] {
  const events: StepEvent[] = []
  for (let step = 0; step < pattern.length; step += 1) {
    const char = pattern[step]
    const boundary = slots.some((slot) => slot.start === step)
    const current = events[events.length - 1]
    if (char === '-' && current != null && !boundary) {
      current.length += 1
    } else if (char === '-' || char === '.') {
      const symbol = char === '-' ? (current?.symbol ?? null) : null
      if (symbol == null && current?.symbol == null && current != null && !boundary) current.length += 1
      else events.push({ start: step, length: 1, symbol })
    } else {
      events.push({ start: step, length: 1, symbol: char })
    }
  }
  return events
}

type NotesFor = (
  symbol: string,
  slot: Slot,
  indexInSlot: number,
) => { notes: NoteSpec[]; extra?: Partial<Beat> }

function pitchedBar(
  pattern: string,
  plan: BarPlan,
  info: MeterInfo,
  stringCount: number,
  notesFor: NotesFor,
  withNames: boolean,
): Beat[] {
  const stepTicks = TICKS[info.step]
  const counters = new Map<Slot, number>()
  return pitchedEvents(pattern, plan.slots).flatMap((event) => {
    const slot = slotAt(plan.slots, event.start)
    let notes: NoteSpec[] = []
    let extra: Partial<Beat> = {}
    if (event.symbol != null) {
      // Arpeggios count their own notes, from the chord change on.
      const index = counters.get(slot) ?? 0
      if (event.symbol === 'A') counters.set(slot, index + 1)
      ;({ notes, extra = {} } = notesFor(event.symbol, slot, index))
    }
    if (withNames && slot.showName && event.start === slot.start) extra = { ...extra, chord: slot.diagram }
    return splitTicks(event.length * stepTicks).map(({ code, dotted }, piece) =>
      beat(code, stringCount, piece === 0 ? notes : [], {
        ...(dotted ? { dotted } : {}),
        ...(piece === 0 ? extra : {}),
      }),
    )
  })
}

// ---------------------------------------------------------------------------
// Guitar and keys

const DOWN = effects({ stroke: { strokeType: 'down', strokeLength: 32 } })
const UP = effects({ stroke: { strokeType: 'up', strokeLength: 32 } })

function strings(voicing: Voicing): [number, number][] {
  return playedStrings(voicing)
}

function guitarNotes(style: JamStyle, voicingOf: (chord: ParsedChord) => Voicing): NotesFor {
  const ring: Partial<Note> = style.guitar.letRing ? { letRing: true } : {}
  const pm: Partial<Note> = { palmMute: true }
  const spec = (list: [number, number][], more: Partial<Note> = {}): NoteSpec[] =>
    list.map(([string, fret]) => [string, fret, { ...ring, ...more }])
  return (symbol, slot, index) => {
    const full = strings(voicingOf(slot.chord))
    const power = strings(builtInVoicing(slot.chord, { power: true }))
    const [rootString, rootFret] = power[0]
    switch (symbol) {
      case 'D':
        return { notes: spec(full), extra: DOWN }
      case 'd':
        return { notes: spec(full.slice(0, 4)), extra: DOWN }
      case 'U':
        return { notes: spec(full.slice(-4)), extra: UP }
      case 'X':
        return { notes: spec(full, { dead: true }), extra: DOWN }
      case 'P':
        return { notes: spec(power, pm) }
      case 'p':
        return { notes: spec(power.slice(0, 1), pm) }
      case 'B':
        return { notes: spec(full.slice(0, 1)) }
      case 'A': {
        const upper = full.slice(1)
        return { notes: spec([upper[index % upper.length]]) }
      }
      case 'T':
        return { notes: spec(full.slice(-3)) }
      case 'Q':
        return { notes: spec([full[0], ...full.slice(-3)]) }
      case 'F':
      case 'S':
        return {
          notes: spec(
            [
              [rootString, rootFret],
              [rootString + 1, rootFret + (symbol === 'F' ? 2 : 4)],
            ],
            pm,
          ),
        }
      case 'C':
        return { notes: spec(full.slice(-4)) }
      default:
        throw new Error(`Unknown guitar step "${symbol}"`)
    }
  }
}

// ---------------------------------------------------------------------------
// Bass

/** MIDI pitch of a pitch class in the bass's lowest octave, E1 (28) to D#2 (39). */
const lowPitch = (pc: number) => 28 + ((pc - 4 + 12) % 12)

/** Where to play a pitch on a 4-string bass: near `anchor` fret, frets 0–15. */
export function placeOnBass(pitch: number, anchor: number): [number, number] {
  let best: [number, number] | null = null
  let bestCost = Infinity
  BASS.forEach((open, string) => {
    const fret = pitch - open
    if (fret < 0 || fret > 15) return
    const cost = Math.abs(fret - anchor) + string * 0.01
    if (cost < bestCost) {
      bestCost = cost
      best = [string, fret]
    }
  })
  if (best == null) throw new Error(`Pitch ${pitch} is out of the bass's range`)
  return best
}

function third(chord: ParsedChord): number {
  return chord.intervals.find((interval) => interval >= 2 && interval <= 5) ?? 4
}

function bassNotes(): NotesFor {
  return (symbol, slot) => {
    const { chord, next } = slot
    const root = lowPitch(chord.root)
    const bass = lowPitch(chord.bass)
    // The root's place sets the hand position: E string up to the 4th fret, else the A string.
    const anchor = bass - 28 <= 4 ? bass - 28 : bass - 33
    const nextBass = lowPitch(next.bass)
    let pitch: number
    let more: Partial<Note> = {}
    switch (symbol) {
      case 'R':
        pitch = bass
        break
      case '5':
        pitch = root + 7
        break
      case '8':
        pitch = root + 12
        break
      case '3':
        pitch = root + third(chord)
        break
      case '6':
        pitch = root + 9
        break
      case '7':
        pitch = root + (chord.intervals.includes(11) ? 11 : 10)
        break
      case 'A':
        // A half step below the next chord's bass note (above it when that is lower).
        if (next.bass === chord.bass) pitch = root + 7
        else pitch = nextBass > bass ? nextBass - 1 : nextBass + 1
        break
      case 'x':
        pitch = bass
        more = { dead: true }
        break
      default:
        throw new Error(`Unknown bass step "${symbol}"`)
    }
    const [string, fret] = placeOnBass(pitch, anchor)
    return { notes: [[string, fret, more]] }
  }
}

// ---------------------------------------------------------------------------
// Drums

interface Hit {
  drum: DrumName
  more?: Partial<Note>
}

const HIT_MARKS: Record<string, Partial<Note> | undefined> = {
  x: undefined,
  X: { accentuated: true },
  g: { ghost: true },
}

function drumGrid(pattern: Record<string, string>, info: MeterInfo): Hit[][] {
  const grid: Hit[][] = Array.from({ length: info.steps }, () => [])
  for (const [drum, row] of Object.entries(pattern)) {
    patternSteps(row)
      .slice(0, info.steps)
      .split('')
      .forEach((cell, step) => {
        if (cell in HIT_MARKS) grid[step].push({ drum: drum as DrumName, more: HIT_MARKS[cell] })
      })
  }
  return grid
}

/** A crash with the kick instead of the hi-hat or ride on the first step. */
function addCrash(grid: Hit[][]): void {
  grid[0] = grid[0].filter((hit) => hit.drum !== 'hat' && hit.drum !== 'ride' && hit.drum !== 'openHat')
  grid[0].push({ drum: 'crash', more: { accentuated: true } })
  if (!grid[0].some((hit) => hit.drum === 'kick')) grid[0].push({ drum: 'kick' })
}

/** Snare down the toms at the end of the bar, the kick on the last hit. */
function addFill(grid: Hit[][], size: 'small' | 'big', info: MeterInfo): void {
  // Big: two beats, at most half the bar; small: one beat, at most four 16ths.
  const length = size === 'big' ? Math.min(2 * info.beatSteps, info.steps / 2) : Math.min(info.beatSteps, 4)
  const toms: DrumName[] =
    size === 'big' ? ['snare', 'tomHigh', 'tomMid', 'tomLow'] : ['snare', 'tomHigh', 'tomLow']
  // Eighths for long fills in 16th meters, so a big fill doesn't become a drum roll.
  const spacing = info.step === 's' && length >= 8 ? 2 : 1
  for (let j = 0; j < length; j += 1) {
    const step = info.steps - length + j
    const drum = toms[Math.floor((j * toms.length) / length)]
    const kick: Hit[] = j === length - spacing ? [{ drum: 'kick' }] : []
    // the first hit on each drum is the strong one
    const first = j === 0 || toms[Math.floor(((j - 1) * toms.length) / length)] !== drum
    grid[step] = j % spacing === 0 ? [first ? { drum, more: { accentuated: true } } : { drum }, ...kick] : []
  }
}

function drumBar({ drums, drumsTurn }: StylePatterns, plan: BarPlan, info: MeterInfo): Beat[] {
  const grid = drumGrid({ ...drums, ...(plan.turn ? drumsTurn : {}) }, info)
  if (plan.crash) addCrash(grid)
  if (plan.fill !== 'none') addFill(grid, plan.fill, info)
  return drumGridBeats(grid, info)
}

function drumGridBeats(grid: Hit[][], info: MeterInfo): Beat[] {
  const stepTicks = TICKS[info.step]
  const starts = grid
    .map((hits, step) => (hits.length > 0 || step === 0 ? step : -1))
    .filter((step) => step >= 0)
  return starts.flatMap((start, index) => {
    const end = starts[index + 1] ?? info.steps
    const hits: DrumHit[] = grid[start].map(({ drum, more }) => (more ? [DRUMS[drum], more] : DRUMS[drum]))
    return splitTicks((end - start) * stepTicks).map(({ code, dotted }, piece) =>
      d(code, piece === 0 ? hits : [], dotted ? { dotted } : {}),
    )
  })
}

// ---------------------------------------------------------------------------

const COLORS: Record<JamPart, Track['color']> = {
  guitar: { red: 60, green: 140, blue: 90 },
  keys: { red: 150, green: 90, blue: 190 },
  bass: { red: 70, green: 90, blue: 200 },
  drums: { red: 120, green: 120, blue: 120 },
}

function variant(patterns: string[], plan: BarPlan): string {
  return patternSteps(patterns[plan.barsIntoChord % patterns.length])
}

/** Everything the parts are built from. */
interface JamContext {
  style: JamStyle
  patterns: StylePatterns
  info: MeterInfo
  plans: BarPlan[]
  /** The ending bar (the first chord), or null. */
  ending: BarPlan | null
  voicingOf: (chord: ParsedChord) => Voicing
  /** The part that shows the chord names. */
  namesOn: JamPart | null
  channels: Record<Exclude<JamPart, 'drums'>, number>
}

function checkedPatterns(options: JamOptions, style: JamStyle): StylePatterns {
  const patterns = style.patterns[options.meter]
  if (patterns == null) throw new Error(`${style.label} has no ${options.meter} pattern`)
  if (options.bars.length === 0) throw new Error('The progression has no chords')
  const problems = jamProblems(options.bars, options.meter)
  if (problems.length > 0) throw new Error(problems[0])
  if (!JAM_PARTS.some((part) => options.parts[part])) throw new Error('Choose at least one instrument')
  return patterns
}

/** Shapes by chord name: the song's library first, then the built-in table. */
function voicer(style: JamStyle, library: Map<string, Chord> | undefined): (chord: ParsedChord) => Voicing {
  const voicings = new Map<string, Voicing>()
  return (chord) => {
    let voicing = voicings.get(chord.name)
    if (voicing == null) {
      voicing =
        libraryVoicing(library, chord.name) ??
        builtInVoicing(chord, { power: style.guitar.voicing === 'power' })
      voicings.set(chord.name, voicing)
    }
    return voicing
  }
}

function endingPlan(tonic: ParsedChord, info: MeterInfo, diagram: Chord): BarPlan {
  const slot: Slot = { chord: tonic, start: 0, end: info.steps, showName: true, next: tonic, diagram }
  return { slots: [slot], barsIntoChord: 0, fill: 'none', crash: true, turn: false }
}

function letRing(beats: Beat[]): Beat[] {
  for (const one of beats) for (const note of one.notes) if (note) note.letRing = true
  return beats
}

/** One part: its track and its bars (the ending bar held and let ring). */
function buildPart(part: JamPart, ctx: JamContext): { track: Track; bars: Beat[][] } {
  const { style, patterns, info, plans, ending } = ctx
  const held = (symbol: string) => symbol + '-'.repeat(info.steps - 1)
  if (part === 'drums') {
    const bars = plans.map((plan) => drumBar(patterns, plan, info))
    if (ending) bars.push(drumGridBeats(endingDrums(info), info))
    return { track: track('Drums', new Array(DRUM_SLOTS).fill(0), 0, 9, COLORS.drums), bars }
  }
  if (part === 'bass') {
    const notes = bassNotes()
    const bars = plans.map((plan) =>
      pitchedBar(variant(patterns.bass, plan), plan, info, BASS.length, notes, false),
    )
    if (ending) bars.push(letRing(pitchedBar(held('R'), ending, info, BASS.length, notes, false)))
    return { track: track('Bass', BASS, style.bass.program, ctx.channels.bass, COLORS.bass), bars }
  }
  const notes = guitarNotes(style, ctx.voicingOf)
  const guitar = part === 'guitar'
  const names = ctx.namesOn === part
  const pattern = guitar ? patterns.guitar : patterns.keys
  const bars = plans.map((plan) =>
    pitchedBar(variant(pattern, plan), plan, info, GUITAR.length, notes, names),
  )
  if (ending)
    bars.push(letRing(pitchedBar(held(guitar ? 'D' : 'C'), ending, info, GUITAR.length, notes, names)))
  const sound = guitar ? style.guitar : style.keys
  if (!guitar) {
    // Pads sit under the band.
    const first = bars[0]?.find((one) => one.notes.some((note) => note != null))
    if (first) Object.assign(first, { dynamic: 'mp', dynamicPresent: true })
  }
  return { track: track(sound.name, GUITAR, sound.program, ctx.channels[part], COLORS[part]), bars }
}

/** The jam as song data. Throws when the progression is empty or doesn't fit the meter. */
export function generateJam(options: JamOptions): JamResult {
  const style = jamStyle(options.style)
  const patterns = checkedPatterns(options, style)
  const info = METERS[options.meter]
  const progressionBars = Math.max(options.bars.length, options.minBars ?? 0)
  const plans = planBars(options.bars, progressionBars, info)
  const voicingOf = voicer(style, options.library)
  for (const plan of plans)
    for (const slot of plan.slots) slot.diagram = chordDiagram(slot.chord, voicingOf(slot.chord))
  const tonic = options.bars[0][0]
  const withEnding = options.ending ?? true
  const ctx: JamContext = {
    style,
    patterns,
    info,
    plans,
    ending: withEnding ? endingPlan(tonic, info, chordDiagram(tonic, voicingOf(tonic))) : null,
    voicingOf,
    // Chord names go on the guitar track, or on the keys when there is no guitar.
    namesOn: options.parts.guitar ? 'guitar' : options.parts.keys ? 'keys' : null,
    channels: { guitar: 0, keys: 1, bass: 2, ...options.channels },
  }
  const built = JAM_PARTS.filter((part) => options.parts[part]).map((part) => buildPart(part, ctx))
  const tracks = built.map((part) => part.track)
  const song = assembleSong(
    {
      title: options.title ?? `${style.label} jam`,
      subtitle: progressionSummary(options.bars),
      artist: 'SereneTab jam',
      author: 'SereneTab jam',
      instructions: '',
    },
    options.tempo,
    jamBarSettings(progressionBars, withEnding, info, tonic, style, options.tempo),
    tracks,
    built.map((part) => part.bars),
  )
  // Voice 2 as rests now rather than on load, so added tracks need no load step.
  const barTicks = TICKS[info.step] * info.steps
  for (const [t, trackBars] of song.measures.entries()) {
    for (const voices of trackBars) voices[1] = restBeats(barTicks, tracks[t].numStrings)
  }
  return { song, progressionBars }
}

function jamBarSettings(
  progressionBars: number,
  ending: boolean,
  info: MeterInfo,
  tonic: ParsedChord,
  style: JamStyle,
  tempo: number,
) {
  const key = keyOfChord(tonic)
  return plainBars(progressionBars + (ending ? 1 : 0), (bar, index) => {
    bar.numerator = info.numerator
    bar.denominator = info.denominator
    bar.keySignature = key.fifths
    bar.keyMinor = key.minor
    if (index === 0) {
      bar.bpm = tempo
      bar.marker = { text: style.label, color: { red: 200, green: 120, blue: 30 } }
    }
    if (ending && index === progressionBars)
      bar.marker = { text: 'Ending', color: { red: 90, green: 90, blue: 90 } }
  })
}

function endingDrums(info: MeterInfo): Hit[][] {
  const grid: Hit[][] = Array.from({ length: info.steps }, () => [])
  grid[0] = [{ drum: 'crash', more: { accentuated: true } }, { drum: 'kick' }]
  return grid
}

/** "Am F C G" (at most 8 chords, then "…"). */
function progressionSummary(bars: ProgressionBar[]): string {
  const names: string[] = []
  for (const chords of bars)
    for (const chord of chords) if (names[names.length - 1] !== chord.name) names.push(chord.name)
  return names.length > 8 ? `${names.slice(0, 8).join(' ')} …` : names.join(' ')
}
