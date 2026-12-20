import Song, { type Beat, type Chord, type MeasureMetaInfo } from '../../stores/song'
import type { GpifSong } from '../import/songData'
import type { NoteLengthCode } from '../../types/tab'
import { assembleSong, beat, GUITAR, track, type NoteSpec } from '../../data/songBuilder'
import { parseChordName, type ParsedChord } from '../../utils/musicTheory'
import { keyOfChord } from '../jam/chordProgression'
import { builtInVoicing, chordDiagram, playedStrings, type Voicing } from '../jam/voicings'
import type { ChordSheet, SheetSegment } from './sheetModel'

/**
 * A chord sheet as a song (audit Big win 41): one strummed guitar track in slash notation,
 * the chord names (with diagrams) where they change and the lyrics one word per beat.
 *
 * A sheet has no rhythm, so the bars are made up: each chord gets one bar, more when its
 * words don't fit on the beats (then eighths), and every lyric line starts a bar
 * (`measureMeta.lineBreak`, so the song sheet view finds the lines again). Section names
 * become markers, `{comment}` lines the text of the next beat.
 */

export interface SheetSongOptions {
  /** Beats per minute when the sheet doesn't say. */
  tempo?: number
}

const DEFAULT_TEMPO = 90
/** Acoustic guitar (steel), General MIDI 26 (program 25). */
const STEEL_GUITAR = 25
const MARKER_COLOR = { red: 40, green: 120, blue: 200 }
const NO_CHORD = /^N\.?C\.?$/i

const SLOT: Record<number, NoteLengthCode> = { 1: 'w', 2: 'h', 4: 'q', 8: 'e', 16: 's' }
const HALF: Partial<Record<NoteLengthCode, NoteLengthCode>> = { w: 'h', h: 'q', q: 'e', e: 's', s: 't' }

interface Meter {
  numerator: number
  denominator: number
}

function meterOf(time: string): Meter {
  const match = /^(\d+)\/(\d+)$/.exec(time)
  const numerator = Number(match?.[1])
  const denominator = Number(match?.[2])
  if (numerator >= 1 && numerator <= 16 && SLOT[denominator] != null) return { numerator, denominator }
  return { numerator: 4, denominator: 4 }
}

/**
 * A chord name the voicing tables can read: "Cmaj7#11" → "Cmaj7", "Am(add9)" → "Amadd9";
 * null for names that aren't chords at all.
 */
export function readableChord(name: string): ParsedChord | null {
  const [main, bass] = name.replace(/[()]/g, '').split('/')
  for (let end = main.length; end >= 1; end -= 1) {
    const withBass = bass != null ? `${main.slice(0, end)}/${bass}` : main.slice(0, end)
    const parsed = parseChordName(withBass) ?? parseChordName(main.slice(0, end))
    if (parsed != null) return { ...parsed, name }
  }
  return null
}

/** One strum: the voicing's strings, or all six muted for "no chord". */
function strumNotes(voicing: Voicing | null): NoteSpec[] {
  if (voicing == null) return GUITAR.map((_, string): NoteSpec => [string, 0, { dead: true }])
  return playedStrings(voicing).map(([string, fret]): NoteSpec => [string, fret])
}

interface Harmony {
  /** The diagram written on the beat where this chord starts. */
  diagram: Chord | null
  voicing: Voicing | null
}

class SheetSongWriter {
  readonly bars: Beat[][] = []
  readonly meta: MeasureMetaInfo[] = []
  private harmony: Harmony = { diagram: null, voicing: null }
  private readonly harmonies = new Map<string, Harmony>()
  private pendingMarker: string | null = null
  private pendingLineBreak = false
  private pendingText: string[] = []

  constructor(
    private readonly meter: Meter,
    private readonly keySignature: { fifths: number; minor: boolean },
  ) {}

  section(label: string): void {
    this.pendingMarker = label
  }

  comment(text: string): void {
    this.pendingText.push(text)
  }

  line(segments: SheetSegment[]): void {
    this.pendingLineBreak = true
    segments.forEach((segment, i) => {
      const next = segments[i + 1]
      const words = segment.text.trim() === '' ? [] : segment.text.trim().split(/\s+/)
      // A word cut by a chord ("beau[C]tiful") continues on the next segment's first beat.
      if (words.length > 0 && next != null && /\S$/.test(segment.text) && /^\S/.test(next.text)) {
        words[words.length - 1] += '-'
      }
      const starts = segment.chord != null
      if (starts) this.harmony = this.harmonyOf(segment.chord!)
      this.chordBars(words, starts)
    })
  }

  private harmonyOf(name: string): Harmony {
    const known = this.harmonies.get(name)
    if (known != null) return known
    let harmony: Harmony = { diagram: null, voicing: null }
    const parsed = NO_CHORD.test(name) ? null : readableChord(name)
    if (parsed != null) {
      const voicing = builtInVoicing(parsed)
      harmony = { diagram: { ...chordDiagram(parsed, voicing), name }, voicing }
    } else if (!NO_CHORD.test(name)) {
      // A name the tables can't read: shown, strummed muted.
      harmony = { diagram: { ...Song.defaultChord(), name, display: true }, voicing: null }
    }
    this.harmonies.set(name, harmony)
    return harmony
  }

  /** The bars of one chord (or the chord going on): its words one per beat. */
  private chordBars(words: string[], startsChord: boolean): void {
    const { numerator, denominator } = this.meter
    let slot = SLOT[denominator]
    let slotsPerBar = numerator
    if (words.length > numerator && HALF[slot] != null) {
      slot = HALF[slot]!
      slotsPerBar = numerator * 2
    }
    const barCount = Math.max(1, Math.ceil(words.length / slotsPerBar))
    let word = 0
    for (let bar = 0; bar < barCount; bar += 1) {
      const beats: Beat[] = []
      for (let i = 0; i < slotsPerBar; i += 1) {
        const strum = beat(slot, GUITAR.length, strumNotes(this.harmony.voicing), { slash: true })
        if (word < words.length) strum.lyrics = [words[word]]
        word += 1
        beats.push(strum)
      }
      if (bar === 0 && startsChord && this.harmony.diagram != null)
        beats[0].chord = { ...this.harmony.diagram }
      this.pushBar(beats)
    }
  }

  private pushBar(beats: Beat[]): void {
    const meta = Song.defaultMeasureMeta()
    meta.numerator = this.meter.numerator
    meta.denominator = this.meter.denominator
    meta.timeMeterPresent = this.meta.length === 0
    meta.keySignature = this.keySignature.fifths
    if (this.keySignature.minor) meta.keyMinor = true
    if (this.pendingLineBreak) meta.lineBreak = true
    if (this.pendingMarker) meta.marker = { text: this.pendingMarker, color: { ...MARKER_COLOR } }
    if (this.pendingText.length > 0) beats[0].text = this.pendingText.join(' · ')
    this.pendingLineBreak = false
    this.pendingMarker = null
    this.pendingText = []
    this.meta.push(meta)
    this.bars.push(beats)
  }

  /** Comments after the last line: an empty bar carries them. */
  finish(): void {
    if (this.pendingText.length > 0 || this.bars.length === 0) {
      this.pendingLineBreak = this.bars.length > 0
      const slot = SLOT[this.meter.denominator]
      this.pushBar(Array.from({ length: this.meter.numerator }, () => beat(slot, GUITAR.length, [])))
    }
  }
}

function keyOfSheet(key: string): { fifths: number; minor: boolean } {
  const parsed = key ? parseChordName(key) : null
  return parsed ? keyOfChord(parsed) : { fifths: 0, minor: false }
}

/** The song for a sheet, ready for `loadBuiltSong`. Throws when the sheet has no lines. */
export function buildSongFromSheet(sheet: ChordSheet, options: SheetSongOptions = {}): GpifSong {
  const hasLines = sheet.sections.some((section) => section.lines.some((line) => line.kind === 'lyrics'))
  if (!hasLines) throw new Error('The text has no chords or lyrics.')
  const writer = new SheetSongWriter(meterOf(sheet.time), keyOfSheet(sheet.key))
  for (const section of sheet.sections) {
    if (section.label) writer.section(section.label)
    else if (section.kind === 'chorus') writer.section('Chorus')
    for (const line of section.lines) {
      if (line.kind === 'comment') writer.comment(line.text)
      else writer.line(line.segments)
    }
  }
  writer.finish()
  const guitar = track('Guitar', GUITAR, STEEL_GUITAR, 0, { red: 60, green: 140, blue: 90 })
  guitar.capo = sheet.capo
  return assembleSong(
    { title: sheet.title || 'Chord sheet', subtitle: sheet.subtitle, artist: sheet.artist },
    sheet.tempo ?? options.tempo ?? DEFAULT_TEMPO,
    writer.meta,
    [guitar],
    [writer.bars],
  )
}
