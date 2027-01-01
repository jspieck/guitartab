import type { Beat, Note, Track } from '../stores/song'
import type { MeasureMetaInfo, PlayBackInstrument, TrackAmp } from '../types/song'
import type { GpifSong } from '../services/import/songData'
import type { NoteLengthCode } from '../types/tab'
import Duration from '../utils/duration'
import {
  assembleSong,
  beat,
  d,
  diagramOf,
  type DrumHit,
  effects,
  type NoteSpec,
  plainBars,
  type Shape,
  track,
} from './songBuilder'

/**
 * A text notation for the longer example songs (`data/examples/`), so a part reads like a part
 * and not like beat objects. A line is bars separated by `|`, a bar is beats separated by spaces:
 *
 *   e:A4      an eighth A4 (sounding pitch, C4 = middle C); w h q e s = whole … sixteenth,
 *             `q.` dotted, `e3` triplet
 *   h:A3+E4~  a chord; the flags after its last note count for all its notes
 *   q:-  q:=  a rest; the notes before tied on
 *   @5        the hand moves to the 5th fret: notes go to the strings that lie under it.
 *             `A5/1` names the string (1 = the thinnest)
 *   [Am]      the chord shape (and its diagram) the next strokes play: D U down/up strokes,
 *             d a light one on the low strings, X muted, C all strings at once, R the lowest
 *             string, 1–6 a string of the shape
 *   <mf>      dynamic from here on;  {text} a text over the next beat;  % the bar before again
 *
 * Flags: ~ vibrato, h hammer-on/pull-off to the next note, s slide to the next note, / slid
 * into from below, ^ full bend, v half bend, c quarter-tone curl, p palm mute, r let ring,
 * ! accent, . staccato, x dead, g ghost, t tapped, n natural harmonic, z tremolo picking,
 * < volume swell, w whammy-bar dip.
 */

export interface LineOptions {
  /** Chord shapes by name, lowest string first: `x02210`, or `x-10-12-…` above the 9th fret. */
  shapes?: Record<string, string>
  /** Bar length in quarters (default 4). */
  quarters?: number
  /** Where the hand starts; without one each note takes the string nearest the neck's middle. */
  position?: number
  /** Semitones added to every written pitch (not to chord shapes); the hand moves along. */
  transpose?: number
  /** Straight eighths are played (and written) as a long and a short triplet note. */
  swing?: boolean
}

const QUARTER = 16
const TUPLET = 3
const PITCH_CLASS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }

const bend = (value: number): Partial<Note> => ({
  bendObj: [
    { bendPosition: 0, bendValue: 0, vibrato: 0 },
    { bendPosition: 20, bendValue: value, vibrato: 0 },
    { bendPosition: 60, bendValue: value, vibrato: 0 },
  ],
})

const NOTE_FLAGS: Record<string, () => Partial<Note>> = {
  '~': () => ({ vibrato: true }),
  h: () => ({ pullDown: true }),
  s: () => ({ slide: true }),
  '^': () => bend(100),
  v: () => bend(50),
  c: () => bend(25),
  p: () => ({ palmMute: true }),
  r: () => ({ letRing: true }),
  '!': () => ({ accentuated: true }),
  '.': () => ({ stacatto: true }),
  x: () => ({ dead: true }),
  g: () => ({ ghost: true }),
  t: () => ({ tap: true }),
  n: () => ({ artificialStyle: 'N.H.', letRing: true }),
  z: () => ({ tremoloPicking: true, tremoloPickingLength: 's' }),
}

const WHAMMY_DIP = [
  { position: 0, value: 0, vibrato: 0 },
  { position: 15, value: -50, vibrato: 0 },
  { position: 30, value: 0, vibrato: 0 },
  { position: 60, value: 0, vibrato: 0 },
]

export function pitchOf(name: string): number {
  const match = /^([A-G])([#b]?)(\d)$/.exec(name)
  if (match == null) throw new Error(`Not a pitch: ${name}`)
  const accidental = match[2] === '#' ? 1 : match[2] === 'b' ? -1 : 0
  return 12 * (Number(match[3]) + 1) + PITCH_CLASS[match[1]] + accidental
}

export function shapeOf(frets: string): Shape {
  const shape: Shape = {}
  const list = frets.includes('-') ? frets.split('-') : frets.split('')
  list.forEach((fret, string) => {
    if (fret !== 'x') shape[string] = Number(fret)
  })
  return shape
}

const MAX_FRET = 22

/** How badly a fret lies under the hand; null: out of reach. */
function reach(fret: number, position: number | undefined): number | null {
  if (fret < 0 || fret > MAX_FRET) return null
  if (position == null) return Math.abs(fret - 6)
  if (fret < position - 1 || fret > position + 5) return null
  const outside = fret < position || fret > position + 4
  return fret - position + (outside ? 20 : 0)
}

interface Pitch {
  pitch: number
  /** the string it was put on by hand (0 = lowest) */
  string?: number
}

/** The strings and frets of a chord (or one note), each on its own string, nearest the hand. */
function placeNotes(tuning: number[], pitches: Pitch[], position: number | undefined): [number, number][] {
  let best: { cost: number; places: [number, number][] } | null = null
  const visit = (index: number, used: number[], cost: number, places: [number, number][]): void => {
    if (best != null && cost >= best.cost) return
    if (index === pitches.length) {
      best = { cost, places }
      return
    }
    const { pitch, string: wanted } = pitches[index]
    tuning.forEach((open, string) => {
      if (used.includes(string) || (wanted != null && wanted !== string)) return
      const fret = pitch - open
      const here = wanted != null && fret >= 0 ? 0 : reach(fret, position)
      if (here != null) visit(index + 1, [...used, string], cost + here, [...places, [string, fret]])
    })
  }
  visit(0, [], 0, [])
  const found = best as { places: [number, number][] } | null
  if (found == null) {
    throw new Error(`Can't play ${pitches.map(({ pitch }) => pitch).join('+')} at position ${position}`)
  }
  return found.places
}

/** One beat as it is read, before it becomes `Beat`s. */
interface Written {
  duration: NoteLengthCode
  dotted: boolean
  tuplet: number | null
  notes: NoteSpec[]
  extra: Partial<Beat>
}

const ticksOf = (written: Written) => Duration.getDurationOfNote(written, false)

const STROKES: Record<string, 'down' | 'up'> = { D: 'down', d: 'down', X: 'down', U: 'up' }

/** The strings a stroke on a chord shape plays. */
function strokeNotes(stroke: string, shape: Shape, stringCount: number): NoteSpec[] {
  const all = Object.entries(shape).map(([string, fret]): NoteSpec => [Number(string), fret])
  if (stroke === 'D' || stroke === 'C') return all
  if (stroke === 'X') return all.map(([string]): NoteSpec => [string, 0, { dead: true }])
  if (stroke === 'U') return all.filter(([string]) => string >= 2)
  if (stroke === 'd') return all.filter(([string]) => string <= stringCount - 2)
  if (stroke === 'R') return all.slice(0, 1)
  const string = stringCount - Number(stroke)
  if (shape[string] == null) throw new Error(`The chord has no string ${stroke}`)
  return [[string, shape[string]]]
}

class LineReader {
  private position: number | undefined
  private shape: Shape | null = null
  private dynamic = 'mf'
  /** what goes on the next beat: chord, text, dynamic */
  private pending: Partial<Beat> = {}
  private last: NoteSpec[] = []

  constructor(
    private readonly tuning: number[],
    private readonly options: LineOptions,
  ) {
    this.moveTo(options.position)
  }

  /** Reads a token; a beat, or null for a sign that changes what follows. */
  read(token: string): Written | null {
    if (token.startsWith('{')) this.pending.text = token.slice(1, -1)
    else if (token.startsWith('@')) this.moveTo(Number(token.slice(1)))
    else if (token.startsWith('[')) this.setChord(token.slice(1, -1))
    else if (token.startsWith('<')) {
      this.dynamic = token.slice(1, -1)
      this.pending.dynamicPresent = true
    } else return this.readBeat(token)
    return null
  }

  private moveTo(position: number | undefined): void {
    this.position = position == null ? undefined : position + (this.options.transpose ?? 0)
  }

  private setChord(name: string): void {
    const frets = this.options.shapes?.[name]
    if (frets == null) throw new Error(`No shape for the chord ${name}`)
    this.shape = shapeOf(frets)
    this.pending.chord = diagramOf(name, this.shape)
  }

  private readBeat(token: string): Written {
    const match = /^([whqest])(\.?)(3?):(.+)$/.exec(token)
    if (match == null) throw new Error(`Not a beat: ${token}`)
    const [, duration, dot, triplet, content] = match
    const extra: Partial<Beat> = { ...this.pending, dynamic: this.dynamic }
    this.pending = {}
    const notes = this.readNotes(content, extra)
    return {
      duration: duration as NoteLengthCode,
      dotted: dot === '.',
      tuplet: triplet === '' ? null : TUPLET,
      notes,
      extra,
    }
  }

  private readNotes(content: string, extra: Partial<Beat>): NoteSpec[] {
    if (content === '-') return []
    if (content === '=') return tieOn(this.last)
    const parts = content.split('+').map((part) => {
      const found = /^([A-G][#b]?\d(?:\/\d)?|[DUdXCR1-6])(.*)$/.exec(part)
      if (found == null) throw new Error(`Not a note: ${part}`)
      return { head: found[1], flags: found[2] }
    })
    const shared = parts[parts.length - 1].flags
    const stroke = STROKES[parts[0].head]
    const beatEffects = {
      ...(stroke ? { stroke: { strokeType: stroke, strokeLength: 32 } } : {}),
      ...(shared.includes('<') ? { fadeIn: true } : {}),
      ...(shared.includes('w') ? { tremoloBar: WHAMMY_DIP } : {}),
    }
    if (Object.keys(beatEffects).length > 0) Object.assign(extra, effects(beatEffects))

    const pitched = parts.filter(({ head }) => head.length > 1)
    const places = placeNotes(
      this.tuning,
      pitched.map(({ head }) => this.pitch(head)),
      this.position,
    )
    const notes = parts.flatMap(({ head, flags }): NoteSpec[] => {
      const where: NoteSpec[] =
        head.length > 1
          ? [places[pitched.findIndex((part) => part.head === head)]]
          : strokeNotes(head, this.needShape(head), this.tuning.length)
      return where.map(([string, fret, more]) => [
        string,
        fret,
        { ...more, ...noteEffects(new Set(flags + shared), string, fret) },
      ])
    })
    this.last = notes
    return notes
  }

  private needShape(stroke: string): Shape {
    if (this.shape == null) throw new Error(`The stroke ${stroke} has no chord`)
    return this.shape
  }

  private pitch(head: string): Pitch {
    const [name, string] = head.split('/')
    return {
      pitch: pitchOf(name) + (this.options.transpose ?? 0),
      ...(string != null ? { string: this.tuning.length - Number(string) } : {}),
    }
  }
}

function tieOn(notes: NoteSpec[]): NoteSpec[] {
  return notes.map(([string, fret]) => [string, fret, { tied: true }])
}

function noteEffects(flags: Set<string>, string: number, fret: number): Partial<Note> {
  const note: Partial<Note> = {}
  for (const flag of flags) {
    if (flag === '<' || flag === 'w') continue
    if (flag === '/') {
      note.graceObj = {
        fret: Math.max(0, fret - 2),
        string,
        height: 0,
        dynamic: 'mf',
        transition: 'slide',
        duration: 's',
        setOnBeat: 'before',
        dead: false,
      }
      continue
    }
    const effect = NOTE_FLAGS[flag]
    if (effect == null) throw new Error(`Unknown flag ${flag}`)
    Object.assign(note, effect())
  }
  return note
}

const rounded = (ticks: number) => Math.round(ticks * 1e6) / 1e6

/**
 * Swing: an off-beat eighth comes at two thirds of its beat. Beats that start or end there are
 * cut at the beat lines into triplet notes tied together; the rest stays as written.
 */
function swung(bar: Written[]): Written[] {
  const out: Written[] = []
  let at = 0
  for (const written of bar) {
    // rounded: three triplets add up to 15.999…
    const start = rounded(at)
    at += ticksOf(written)
    const end = rounded(at)
    const offBeat = (ticks: number) => Math.abs((ticks % QUARTER) - QUARTER / 2) < 1e-6
    if (written.tuplet != null || (!offBeat(start) && !offBeat(end))) {
      out.push(written)
      continue
    }
    let from = start
    while (from < end - 1e-6) {
      const to = Math.min(end, (Math.floor(from / QUARTER) + 1) * QUARTER)
      const whole = to - from === QUARTER
      const later = from > start
      out.push({
        duration: whole || !offBeat(from) ? 'q' : 'e',
        dotted: false,
        tuplet: whole ? null : TUPLET,
        notes: later ? tieOn(written.notes) : written.notes,
        extra: later ? { dynamic: written.extra.dynamic } : written.extra,
      })
      from = to
    }
  }
  return out
}

/** Reads a line (see the top of this file) into bars; every bar must be exactly full. */
export function line(tuning: number[], text: string, options: LineOptions = {}): Beat[][] {
  const reader = new LineReader(tuning, options)
  const length = (options.quarters ?? 4) * QUARTER
  const bars: Written[][] = []
  for (const source of text.split('|')) {
    const tokens = source.match(/\{[^}]*\}|\S+/g) ?? []
    if (tokens.length === 0) continue
    if (tokens[0] === '%') {
      const previous = bars[bars.length - 1]
      if (previous == null) throw new Error('% has no bar before it')
      bars.push(previous.map((written) => ({ ...written, extra: withoutSigns(written.extra) })))
      continue
    }
    const bar = tokens.flatMap((token) => reader.read(token) ?? [])
    const ticks = bar.reduce((sum, written) => sum + ticksOf(written), 0)
    if (Math.abs(ticks - length) > 1e-6)
      throw new Error(`Bar ${bars.length + 1} has ${ticks / QUARTER} quarters: ${source.trim()}`)
    bars.push(options.swing ? swung(bar) : bar)
  }
  return bars.map((bar) =>
    bar.map(({ duration, dotted, tuplet, notes, extra }) =>
      beat(duration, tuning.length, notes, { ...extra, dotted, tuplet }),
    ),
  )
}

/** A repeated bar doesn't show its chord, text and dynamic again. */
function withoutSigns(extra: Partial<Beat>): Partial<Beat> {
  const copy = { ...extra }
  delete copy.chord
  delete copy.text
  delete copy.dynamicPresent
  return copy
}

// ---------------------------------------------------------------------------
// Drums: a grid per drum, a character per step

const KIT = {
  kick: 36,
  stick: 37,
  snare: 38,
  clap: 39,
  floor: 41,
  tomLow: 45,
  tomMid: 47,
  tomHigh: 48,
  hat: 42,
  pedal: 44,
  open: 46,
  crash: 49,
  ride: 51,
  china: 52,
  bell: 53,
  tambourine: 54,
  splash: 55,
} as const

export type DrumGrid = Partial<Record<keyof typeof KIT, string>>

const HITS: Record<string, Partial<Note>> = { x: {}, X: { accentuated: true }, o: { ghost: true } }

export interface GridOptions {
  /** Steps per quarter: 4 (sixteenths) or 3 (triplet eighths). */
  steps?: 3 | 4
  quarters?: number
  dynamic?: string
  text?: string
}

/** The written length of a hit that is followed by `gap` empty steps within its quarter. */
function stepLength(gap: number, steps: 3 | 4): { duration: NoteLengthCode; extra: Partial<Beat> } {
  if (gap === steps) return { duration: 'q', extra: {} }
  if (steps === 3) return { duration: gap === 2 ? 'q' : 'e', extra: { tuplet: TUPLET } }
  if (gap === 3) return { duration: 'e', extra: { dotted: true } }
  return { duration: gap === 2 ? 'e' : 's', extra: {} }
}

/**
 * One bar of drums. Each drum is a string with a character per step: `x` a hit, `X` an accent,
 * `o` a ghost note, `.` nothing; spaces are only for reading. Shorter strings repeat.
 */
export function drumBar(grid: DrumGrid, options: GridOptions = {}): Beat[] {
  const { steps = 4, quarters = 4, dynamic = 'mf', text } = options
  const rows = Object.entries(grid).map(([name, pattern]) => ({
    midi: KIT[name as keyof typeof KIT],
    pattern: pattern.replace(/ /g, ''),
  }))
  const at = Array.from({ length: steps * quarters }, (_, step) =>
    rows.flatMap(({ midi, pattern }): DrumHit[] => {
      const sign = pattern[step % pattern.length]
      if (sign === '.') return []
      if (HITS[sign] == null) throw new Error(`Not a drum hit: ${sign}`)
      return [[midi, HITS[sign]]]
    }),
  )
  const beats: Beat[] = []
  for (let quarter = 0; quarter < quarters; quarter += 1) {
    let step = 0
    while (step < steps) {
      let gap = 1
      while (step + gap < steps && at[quarter * steps + step + gap].length === 0) gap += 1
      const { duration, extra } = stepLength(gap, steps)
      const first = beats.length === 0 && text != null ? { text } : {}
      beats.push(d(duration, at[quarter * steps + step], { dynamic, ...extra, ...first }))
      step += gap
    }
  }
  return beats
}

/** The same bar (or bars) again and again. */
export const times = <T>(count: number, bars: T[]): T[] => Array.from({ length: count }, () => bars).flat()

// ---------------------------------------------------------------------------
// The song

export type Mix = Partial<Pick<PlayBackInstrument, 'volume' | 'balance' | 'reverb' | 'chorus'>>

export interface PartTrack {
  name: string
  strings: number[]
  /** General MIDI program, 0-based. */
  program: number
  drums?: boolean
  color: Track['color']
  /** The mixer: volume (100 = full), balance (0 left – 127 right), reverb and chorus (0–127). */
  mix: Mix
  amp?: TrackAmp
}

export interface Section<Part extends string> {
  marker: string
  bars: number
  bpm?: number
  /** Bar length in quarters (default 4). */
  quarters?: number
  /** Key in fifths; default: as the section before. */
  key?: number
  /** Played twice. */
  repeat?: boolean
  /** The tracks that play; the others rest. */
  parts: Partial<Record<Part, Beat[][]>>
}

export interface Arrangement {
  song: GpifSong
  /** Mixer settings by track; a loaded song starts with every track at the same level. */
  mix: Mix[]
}

const MARKER_COLORS = [
  { red: 40, green: 120, blue: 200 },
  { red: 220, green: 60, blue: 60 },
  { red: 60, green: 140, blue: 90 },
  { red: 230, green: 140, blue: 20 },
  { red: 150, green: 90, blue: 190 },
  { red: 90, green: 90, blue: 90 },
]

/** Puts the sections together; every part must have as many bars as its section. */
export function arrange<Part extends string>(
  description: { title: string; subtitle: string; instructions?: string },
  key: { fifths: number; minor?: boolean },
  tracks: Record<Part, PartTrack>,
  sections: Section<Part>[],
): Arrangement {
  const names = Object.keys(tracks) as Part[]
  const metas: Partial<MeasureMetaInfo>[] = []
  const parts: Beat[][][] = names.map(() => [])
  // a section that comes back keeps its colour
  const markers = [...new Set(sections.map(({ marker }) => marker))]
  let fifths = key.fifths
  let quarters = 0
  for (const section of sections) {
    fifths = section.key ?? fifths
    const length = section.quarters ?? 4
    for (let bar = 0; bar < section.bars; bar += 1) {
      const first = bar === 0
      metas.push({
        numerator: length,
        denominator: 4,
        timeMeterPresent: first && length !== quarters,
        keySignature: fifths,
        ...(key.minor ? { keyMinor: true } : {}),
        ...(first && section.bpm != null ? { bpm: section.bpm } : {}),
        ...(first
          ? {
              marker: {
                text: section.marker,
                color: { ...MARKER_COLORS[markers.indexOf(section.marker) % MARKER_COLORS.length] },
              },
            }
          : {}),
        ...(section.repeat && first ? { repeatOpen: true } : {}),
        ...(section.repeat && bar === section.bars - 1 ? { repeatClose: 1 } : {}),
      })
    }
    quarters = length
    names.forEach((name, t) => {
      const bars = section.parts[name] ?? restBars(tracks[name].strings.length, section.bars, length)
      if (bars.length !== section.bars)
        throw new Error(`${section.marker}: ${name} has ${bars.length} of ${section.bars} bars`)
      parts[t].push(...bars)
    })
  }

  let channel = 0
  const built = names.map((name) => {
    const { strings, program, drums, color, amp } = tracks[name]
    // channel 9 is the drums'
    if (!drums && channel === 9) channel += 1
    const made = track(tracks[name].name, strings, program, drums ? 9 : channel, color)
    if (!drums) channel += 1
    if (amp) made.amp = { ...amp }
    return made
  })
  const song = assembleSong(
    {
      artist: 'SereneTab',
      author: 'SereneTab',
      music: 'SereneTab',
      instructions: 'Switch tracks in the sequencer at the bottom; mute one and play it yourself.',
      ...description,
    },
    sections[0].bpm ?? 120,
    plainBars(metas.length, (meta, i) => Object.assign(meta, metas[i])),
    built,
    parts,
  )
  return { song, mix: names.map((name) => tracks[name].mix) }
}

function restBars(stringCount: number, count: number, quarters: number): Beat[][] {
  const durations: NoteLengthCode[] = quarters === 4 ? ['w'] : Array(quarters).fill('q')
  return Array.from({ length: count }, () => durations.map((duration) => beat(duration, stringCount, [])))
}

export const DRUM_STRINGS = [0, 0, 0, 0, 0, 0]
export const COLORS = {
  green: { red: 60, green: 140, blue: 90 },
  red: { red: 220, green: 60, blue: 60 },
  orange: { red: 230, green: 140, blue: 20 },
  purple: { red: 150, green: 90, blue: 190 },
  blue: { red: 70, green: 90, blue: 200 },
  grey: { red: 120, green: 120, blue: 120 },
}
