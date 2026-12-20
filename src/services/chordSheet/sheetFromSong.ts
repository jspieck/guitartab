import type { Beat, MeasureMetaInfo, Track } from '../../types/song'
import Duration from '../../utils/duration'
import { keyFromSignature, keySpelling } from '../../utils/musicTheory'
import { emptySheet, kindOfLabel, type ChordSheet, type SheetLine, type SheetSegment } from './sheetModel'

/**
 * The song sheet of a song (audit Big win 41): its chord names (`beat.chord`) with its
 * lyrics (`beat.lyrics`, first verse) under them, in lines and sections. Works for any song:
 * chords and lyrics may sit on different tracks (a rhythm guitar and a vocal line), they
 * are matched by bar and position. Lines start at `measureMeta.lineBreak` (songs made from
 * a chord sheet) or else every `barsPerLine` bars; sections at markers. Pure.
 */

export interface SongSource {
  measures: ReadonlyArray<ReadonlyArray<ReadonlyArray<ReadonlyArray<Beat | null | undefined>>>>
  measureMeta: readonly MeasureMetaInfo[]
  tracks: readonly Pick<Track, 'capo' | 'name'>[]
  title: string
  subtitle: string
  artist: string
  bpm: number
}

interface SheetEvent {
  tick: number
  chord?: string
  syllable?: string
}

/** Bars per line when the song doesn't say where lines start. */
export const DEFAULT_BARS_PER_LINE = 4

function countPerTrack(source: SongSource, has: (beat: Beat) => boolean): number[] {
  return source.measures.map((bars) => {
    let count = 0
    for (const voices of bars)
      for (const beats of voices) for (const one of beats) if (one && has(one)) count += 1
    return count
  })
}

/** The track with the most beats that pass `has`; -1 when none has any. */
function bestTrack(source: SongSource, has: (beat: Beat) => boolean, prefer: number): number {
  const counts = countPerTrack(source, has)
  if ((counts[prefer] ?? 0) > 0) return prefer
  let best = -1
  counts.forEach((count, track) => {
    if (count > 0 && (best < 0 || count > counts[best])) best = track
  })
  return best
}

const hasChord = (beat: Beat) => (beat.chord?.name ?? '').trim() !== ''
const hasLyric = (beat: Beat) => (beat.lyrics?.[0] ?? '') !== ''

/** Each beat of a voice with its start in ticks from the bar start. */
function* timedBeats(beats: ReadonlyArray<Beat | null | undefined>): Generator<[Beat, number]> {
  let tick = 0
  for (const one of beats) {
    if (one == null) continue
    yield [one, tick]
    tick += Duration.getDurationOfNote(one, false)
  }
}

function barEvents(source: SongSource, bar: number, chordTrack: number, lyricTrack: number): SheetEvent[] {
  const events: SheetEvent[] = []
  const seenChordTicks = new Set<number>()
  for (const voice of source.measures[chordTrack]?.[bar] ?? []) {
    for (const [one, tick] of timedBeats(voice)) {
      if (!hasChord(one) || seenChordTicks.has(tick)) continue
      seenChordTicks.add(tick)
      events.push({ tick, chord: one.chord!.name.trim() })
    }
  }
  // The first voice with lyrics in this bar (lyrics usually sit in voice 1).
  const voices = source.measures[lyricTrack]?.[bar] ?? []
  const lyricVoice = voices.find((voice) => voice.some((one) => one != null && hasLyric(one)))
  if (lyricVoice != null) {
    for (const [one, tick] of timedBeats(lyricVoice)) {
      if (hasLyric(one)) events.push({ tick, syllable: one.lyrics![0] })
    }
  }
  // A chord sounds from its beat on, so it comes before a syllable on the same beat.
  return events.sort((a, b) => a.tick - b.tick || (a.chord != null ? -1 : 1))
}

/** Builds one line's segments from its events, joining hyphenated syllables into words. */
class LineWriter {
  private segments: SheetSegment[] = []
  private current: SheetSegment = { chord: null, text: '' }
  /** The last syllable ended a word: a space before the next one. */
  private wordEnded = false

  chord(name: string): void {
    this.flush(true)
    this.current = { chord: name, text: '' }
  }

  syllable(syllable: string): void {
    const open = syllable.length > 1 && syllable.endsWith('-')
    if (this.wordEnded && this.current.text !== '') this.current.text += ' '
    this.current.text += open ? syllable.replace(/-+$/, '') : syllable
    this.wordEnded = !open
  }

  private flush(beforeChord: boolean): void {
    if (this.current.chord == null && this.current.text === '') return
    if (beforeChord) {
      // "[G]Hello [C]world", but "beau[C]tiful" when the word goes on; "[G] [C]" without words.
      if (this.current.text === '') this.current.text = ' '
      else if (this.wordEnded) this.current.text += ' '
    }
    this.segments.push(this.current)
    this.current = { chord: null, text: '' }
  }

  finish(): SheetSegment[] {
    this.flush(false)
    const segments = this.segments
    this.segments = []
    this.wordEnded = false
    return segments
  }
}

/** Walks the bars into sections and lines. */
class SheetCollector {
  private readonly line = new LineWriter()
  private lines: SheetLine[] = []
  private barsInLine = 0
  private readonly songHasLines: boolean

  constructor(
    private readonly source: SongSource,
    private readonly sheet: ChordSheet,
    private readonly chordTrack: number,
    private readonly lyricTrack: number,
    private readonly barsPerLine: number,
  ) {
    this.songHasLines = source.measureMeta.some((meta) => meta.lineBreak === true)
    this.startSection('')
  }

  endLine(): void {
    const segments = this.line.finish()
    if (segments.length > 0) this.lines.push({ kind: 'lyrics', segments })
    this.barsInLine = 0
  }

  private startSection(label: string): void {
    this.endLine()
    this.lines = []
    this.sheet.sections.push({ label, kind: label ? kindOfLabel(label) : 'verse', lines: this.lines })
  }

  private startsLine(meta: MeasureMetaInfo): boolean {
    return this.songHasLines ? meta.lineBreak === true : this.barsInLine >= this.barsPerLine
  }

  bar(meta: MeasureMetaInfo, bar: number): void {
    const marker = meta.marker?.text.trim()
    if (marker) this.startSection(marker)
    else if (this.startsLine(meta)) this.endLine()
    // Comments a chord sheet left on a line's first beat (`{c: …}`).
    const text = meta.lineBreak ? this.source.measures[this.chordTrack]?.[bar]?.[0]?.[0]?.text : undefined
    if (text) this.lines.push({ kind: 'comment', text })
    const events = barEvents(this.source, bar, Math.max(this.chordTrack, 0), Math.max(this.lyricTrack, 0))
    for (const event of events) {
      if (event.chord != null && this.chordTrack >= 0) this.line.chord(event.chord)
      if (event.syllable != null && this.lyricTrack >= 0) this.line.syllable(event.syllable)
    }
    this.barsInLine += 1
  }
}

function keyName(meta: MeasureMetaInfo | undefined): string {
  if (meta == null || (meta.keySignature === 0 && !meta.keyMinor)) return ''
  const key = keyFromSignature(meta.keySignature, meta.keyMinor === true)
  return keySpelling(key)[key.tonic] + (key.minor ? 'm' : '')
}

/**
 * The sheet of `source`. `preferTrack` is taken for chords and lyrics when it has them
 * (the edited track); otherwise the tracks with the most of each.
 */
export function sheetFromSong(
  source: SongSource,
  {
    preferTrack = 0,
    barsPerLine = DEFAULT_BARS_PER_LINE,
  }: { preferTrack?: number; barsPerLine?: number } = {},
): ChordSheet {
  const sheet = emptySheet()
  sheet.title = source.title
  sheet.subtitle = source.subtitle
  sheet.artist = source.artist
  sheet.tempo = Math.round(source.bpm)
  const first = source.measureMeta[0]
  if (first != null) sheet.time = `${first.numerator}/${first.denominator}`
  sheet.key = keyName(first)
  const chordTrack = bestTrack(source, hasChord, preferTrack)
  const lyricTrack = bestTrack(source, hasLyric, preferTrack)
  if (chordTrack < 0 && lyricTrack < 0) return sheet
  sheet.capo = chordTrack >= 0 ? (source.tracks[chordTrack]?.capo ?? 0) : 0
  const collector = new SheetCollector(source, sheet, chordTrack, lyricTrack, barsPerLine)
  source.measureMeta.forEach((meta, bar) => collector.bar(meta, bar))
  collector.endLine()
  sheet.sections = sheet.sections.filter((section) => section.lines.length > 0)
  return sheet
}
