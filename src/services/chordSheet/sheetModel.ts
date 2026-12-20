/**
 * Chord sheets (audit Big win 41): lyrics with chord names over them, the way strummers
 * write and share songs. Pure: reading ChordPro and plain "chords over lyrics" text into
 * one model, writing ChordPro and plain text, transposing.
 *
 * ChordPro (https://www.chordpro.org): `{title: …}` directives and chords in brackets
 * inside the lyrics, `[Am]There is a [C]house`. Plain text: a line of chord names above
 * a lyric line, the columns saying where each chord falls.
 */

import { transposeChordName } from '../../utils/songTranspose'

/** A piece of a lyric line: the chord that starts here (null = the one before goes on) and the words up to the next. */
export interface SheetSegment {
  chord: string | null
  text: string
}

export type SheetLine = { kind: 'lyrics'; segments: SheetSegment[] } | { kind: 'comment'; text: string }

export type SectionKind = 'verse' | 'chorus' | 'bridge' | 'other'

export interface SheetSection {
  /** "Verse 1", "Chorus"; '' for an unnamed paragraph. */
  label: string
  kind: SectionKind
  lines: SheetLine[]
}

export interface ChordSheet {
  title: string
  subtitle: string
  artist: string
  /** As written: "G", "Em". */
  key: string
  capo: number
  tempo: number | null
  /** "4/4", "3/4", "6/8"; '' when the sheet doesn't say. */
  time: string
  sections: SheetSection[]
}

export function emptySheet(): ChordSheet {
  return { title: '', subtitle: '', artist: '', key: '', capo: 0, tempo: null, time: '', sections: [] }
}

// --- Chord names --------------------------------------------------------------------------

/**
 * A chord name as chord sheets write them: capital root, then anything chord-like
 * (m, 7, maj7, sus4, add9, dim, aug, +, °, ø, b5, #11, (add9)), optional slash bass.
 * Strict about the capital root so lyric words ("a", "Be", "Do") aren't taken for chords.
 */
const CHORD_TOKEN =
  /^[A-G](?:#|b|♯|♭)?(?:maj|min|dim|aug|sus|add|alt|M|m|Δ|°|ø|\+|-|\d|#|b|♯|♭|\(|\))*(?:\/[A-G](?:#|b|♯|♭)?)?$/

const NO_CHORD = /^(?:N\.?C\.?|n\.c\.)$/

export function isChordName(token: string): boolean {
  return NO_CHORD.test(token) || CHORD_TOKEN.test(token)
}

/** Symbols in a chord line that aren't chords: bar lines, repeats, dashes. */
const CHORD_LINE_EXTRA = /^(?:\|+:?|:?\|+|-+|\/+|%|\.+|x\d+|\(x\d+\)|\d+x|\*)$/i

/** A line of chord names only (bar lines and `x2` allowed), at least one of them. */
export function isChordLine(line: string): boolean {
  const tokens = line.trim().split(/\s+/).filter(Boolean)
  if (tokens.length === 0) return false
  let chords = 0
  for (const token of tokens) {
    if (isChordName(token)) chords += 1
    else if (!CHORD_LINE_EXTRA.test(token)) return false
  }
  return chords > 0
}

// --- Sections -----------------------------------------------------------------------------

const SECTION_WORDS: [RegExp, SectionKind][] = [
  [/^(?:chorus|refrain|ref\.?)\b/i, 'chorus'],
  [/^(?:verse|strophe|vers)\b/i, 'verse'],
  [/^bridge\b/i, 'bridge'],
  [/^(?:intro|outro|pre-?chorus|interlude|solo|instrumental|ending|coda|tag|break|hook|riff)\b/i, 'other'],
]

export function kindOfLabel(label: string): SectionKind {
  for (const [pattern, kind] of SECTION_WORDS) if (pattern.test(label.trim())) return kind
  return 'other'
}

/** "[Verse 1]", "Chorus:", "(Bridge)", "INTRO" as a heading line; null for anything else. */
export function sectionHeading(line: string): string | null {
  const trimmed = line.trim()
  const bracketed = /^[[(](.+?)[\])]:?$/.exec(trimmed)
  const text = bracketed?.[1] ?? trimmed.replace(/:$/, '')
  if (text.length > 30) return null
  if (!SECTION_WORDS.some(([pattern]) => pattern.test(text))) return null
  // "Chorus" alone, "Verse 2", "Chorus x2": a heading. "Chorus line of the song": lyrics.
  if (!bracketed && !/^[A-Za-z-]+\.?(?:\s+(?:\d+|[IVX]+|x\d+|\(x\d+\)))?:?$/.test(trimmed)) return null
  return text.replace(/\s+/g, ' ')
}

// --- Plain text: chords over lyrics -------------------------------------------------------

/**
 * A chord typed one column into a word ("C" over the "u" of "out") meant the word: hand-
 * aligned sheets are often off by one. Further inside a word it marks a syllable and stays.
 */
function snapToWord(lyric: string, at: number): number {
  const inWord = /\S/.test(lyric[at] ?? '') && /\S/.test(lyric[at - 1] ?? '')
  const wordStart = at === 1 || /\s/.test(lyric[at - 2] ?? '')
  return inWord && wordStart ? at - 1 : at
}

/** Splits a lyric line at the columns of the chords written above it. */
export function mergeChordLine(chordLine: string, lyricLine: string): SheetSegment[] {
  const chords: { chord: string; at: number }[] = []
  for (const match of chordLine.matchAll(/\S+/g)) {
    if (isChordName(match[0])) chords.push({ chord: match[0], at: snapToWord(lyricLine, match.index ?? 0) })
  }
  if (chords.length === 0) return lyricLine.trim() === '' ? [] : [{ chord: null, text: lyricLine }]
  const lyric = lyricLine.replace(/\s+$/, '')
  const segments: SheetSegment[] = []
  if (chords[0].at > 0 && lyric.slice(0, chords[0].at).trim() !== '') {
    segments.push({ chord: null, text: lyric.slice(0, chords[0].at) })
  }
  chords.forEach(({ chord, at }, i) => {
    const end = i + 1 < chords.length ? chords[i + 1].at : Infinity
    segments.push({ chord, text: lyric.slice(at, end === Infinity ? undefined : end) })
  })
  return segments
}

function chordsOnly(chordLine: string): SheetSegment[] {
  return [...chordLine.matchAll(/\S+/g)]
    .map((match) => match[0])
    .filter(isChordName)
    .map((chord) => ({ chord, text: '' }))
}

class SheetBuilder {
  readonly sheet = emptySheet()
  private section: SheetSection | null = null

  startSection(label: string, kind: SectionKind = label ? kindOfLabel(label) : 'verse'): void {
    this.section = { label, kind, lines: [] }
    this.sheet.sections.push(this.section)
  }

  /** A blank line: the next lines start a new unnamed paragraph (an empty one is dropped). */
  paragraphBreak(): void {
    if (this.section != null && this.section.lines.length > 0) this.section = null
  }

  addLine(line: SheetLine): void {
    if (this.section == null) this.startSection('')
    this.section!.lines.push(line)
  }

  finish(): ChordSheet {
    this.sheet.sections = this.sheet.sections.filter((section) => section.lines.length > 0)
    return this.sheet
  }

  get current(): SheetSection | null {
    return this.section
  }
}

/** Reads "chords over lyrics" text: chord lines pair with the lyric line under them. */
export function parseChordsOverLyrics(text: string): ChordSheet {
  const lines = text.replace(/\r\n?/g, '\n').replace(/\t/g, '    ').split('\n')
  const builder = new SheetBuilder()
  let index = 0
  // A first line that is neither chords nor a heading, followed by a blank line: the title.
  const firstUsed = lines.findIndex((line) => line.trim() !== '')
  if (
    firstUsed >= 0 &&
    !isChordLine(lines[firstUsed]) &&
    sectionHeading(lines[firstUsed]) == null &&
    (lines[firstUsed + 1] ?? '').trim() === ''
  ) {
    const [title, artist] = splitTitle(lines[firstUsed].trim())
    builder.sheet.title = title
    builder.sheet.artist = artist
    index = firstUsed + 1
  }
  for (; index < lines.length; index += 1) {
    const line = lines[index]
    if (line.trim() === '') {
      builder.paragraphBreak()
      continue
    }
    const heading = sectionHeading(line)
    if (heading != null) {
      builder.startSection(heading)
      continue
    }
    if (readSheetInfo(builder.sheet, line)) continue
    if (isChordLine(line)) {
      const next = lines[index + 1]
      if (next != null && next.trim() !== '' && !isChordLine(next) && sectionHeading(next) == null) {
        builder.addLine({ kind: 'lyrics', segments: mergeChordLine(line, next) })
        index += 1
      } else {
        builder.addLine({ kind: 'lyrics', segments: chordsOnly(line) })
      }
      continue
    }
    builder.addLine({ kind: 'lyrics', segments: [{ chord: null, text: line.trim() }] })
  }
  return builder.finish()
}

/** "Capo 3", "Capo: 2nd fret", "Key: G", "Tempo: 96 bpm" lines of a plain-text sheet. */
function readSheetInfo(sheet: ChordSheet, line: string): boolean {
  const capo = /^\s*capo\s*:?\s*(\d{1,2})(?:st|nd|rd|th)?(?:\s+fret)?\s*$/i.exec(line)
  if (capo) {
    sheet.capo = Math.min(12, Number(capo[1]))
    return true
  }
  const key = /^\s*key\s*:?\s*([A-G](?:#|b)?m?)\s*$/i.exec(line)
  if (key) {
    sheet.key = key[1][0].toUpperCase() + key[1].slice(1)
    return true
  }
  const tempo = /^\s*(?:tempo|bpm)\s*:?\s*(\d{2,3})(?:\s*bpm)?\s*$/i.exec(line)
  if (tempo) {
    sheet.tempo = Number(tempo[1])
    return true
  }
  return false
}

function splitTitle(line: string): [string, string] {
  const match = /^(.+?)\s+(?:[-–—]|by)\s+(.+)$/i.exec(line)
  return match ? [match[1].trim(), match[2].trim()] : [line, '']
}

// --- ChordPro -----------------------------------------------------------------------------

const DIRECTIVE = /^\{\s*([A-Za-z_-]+)\s*(?:[:\s]\s*(.*?))?\s*\}$/

const SECTION_DIRECTIVES: Record<string, { kind: SectionKind; label: string }> = {
  start_of_chorus: { kind: 'chorus', label: 'Chorus' },
  soc: { kind: 'chorus', label: 'Chorus' },
  start_of_verse: { kind: 'verse', label: '' },
  sov: { kind: 'verse', label: '' },
  start_of_bridge: { kind: 'bridge', label: 'Bridge' },
  sob: { kind: 'bridge', label: 'Bridge' },
}
const SECTION_ENDS = new Set(['end_of_chorus', 'eoc', 'end_of_verse', 'eov', 'end_of_bridge', 'eob'])
/** Blocks whose lines aren't lyrics (tab, grids, ABC, LilyPond): skipped. */
const SKIPPED_BLOCKS: Record<string, string> = {
  start_of_tab: 'end_of_tab',
  sot: 'eot',
  start_of_grid: 'end_of_grid',
  sog: 'eog',
  start_of_abc: 'end_of_abc',
  start_of_ly: 'end_of_ly',
  start_of_svg: 'end_of_svg',
  start_of_textblock: 'end_of_textblock',
}
const SKIPPED_ENDS: Record<string, string> = { eot: 'end_of_tab', eog: 'end_of_grid' }

/** One ChordPro lyric line: `[Am]There is a [C]house` → segments. */
export function parseChordProLine(line: string): SheetSegment[] {
  const segments: SheetSegment[] = []
  let current: SheetSegment = { chord: null, text: '' }
  let index = 0
  while (index < line.length) {
    const open = line.indexOf('[', index)
    if (open < 0) {
      current.text += line.slice(index)
      break
    }
    const close = line.indexOf(']', open)
    if (close < 0) {
      current.text += line.slice(index)
      break
    }
    current.text += line.slice(index, open)
    const chord = line.slice(open + 1, close).trim()
    // "[*Riff]" is an annotation in ChordPro 6: kept as a chord-line label.
    const name = chord.startsWith('*') ? chord.slice(1) : chord
    if (current.chord != null || current.text !== '') segments.push(current)
    current = { chord: name === '' ? null : name, text: '' }
    index = close + 1
  }
  if (current.chord != null || current.text !== '') segments.push(current)
  return segments
}

/** Directives that set the sheet's metadata. */
const META_DIRECTIVES: Record<string, (sheet: ChordSheet, value: string) => void> = {
  title: (sheet, value) => (sheet.title = value),
  t: (sheet, value) => (sheet.title = value),
  subtitle: (sheet, value) => (sheet.subtitle = value),
  st: (sheet, value) => (sheet.subtitle = value),
  artist: (sheet, value) => (sheet.artist = value),
  key: (sheet, value) => (sheet.key = value),
  capo: (sheet, value) => (sheet.capo = Math.max(0, Math.min(12, parseInt(value, 10) || 0))),
  tempo: (sheet, value) => {
    const tempo = parseFloat(value)
    sheet.tempo = Number.isFinite(tempo) && tempo > 0 ? tempo : null
  },
  time: (sheet, value) => {
    if (/^\d+\/\d+$/.test(value)) sheet.time = value
  },
}
const COMMENT_DIRECTIVES = new Set(['comment', 'c', 'comment_italic', 'ci', 'comment_box', 'cb', 'highlight'])
/** Known directives with nothing to show here (layout, chord definitions, more metadata). */
const IGNORED_DIRECTIVES = new Set([
  'new_page',
  'np',
  'new_physical_page',
  'npp',
  'column_break',
  'colb',
  'columns',
  'col',
  'define',
  'chord',
  'meta',
  'album',
  'composer',
  'lyricist',
  'arranger',
  'copyright',
  'year',
  'duration',
  'sorttitle',
])

/** Reads ChordPro line by line; one method per kind of line. */
class ChordProReader {
  private readonly builder = new SheetBuilder()
  private skipUntil: string | null = null
  private inSection = false

  constructor(private readonly warnings: string[]) {}

  read(text: string): ChordSheet {
    for (const raw of text.replace(/\r\n?/g, '\n').split('\n')) this.line(raw.replace(/\s+$/, ''))
    return this.builder.finish()
  }

  private line(line: string): void {
    const directive = DIRECTIVE.exec(line.trim())
    if (this.skipUntil != null) {
      const name = directive?.[1].toLowerCase()
      if (name === this.skipUntil || (name != null && SKIPPED_ENDS[name] === this.skipUntil))
        this.skipUntil = null
    } else if (directive != null) {
      this.directive(directive[1].toLowerCase().replace(/-/g, '_'), (directive[2] ?? '').trim())
    } else if (line.trim() === '') {
      if (!this.inSection) this.builder.paragraphBreak()
    } else if (!line.trim().startsWith('#')) {
      this.builder.addLine({ kind: 'lyrics', segments: parseChordProLine(line) })
    }
  }

  private directive(name: string, value: string): void {
    if (this.sectionDirective(name, value)) return
    if (SKIPPED_BLOCKS[name] != null) {
      this.skipUntil = SKIPPED_BLOCKS[name]
      this.warnings.push(name.includes('tab') || name === 'sot' ? 'tab blocks' : 'grid and notation blocks')
    } else if (META_DIRECTIVES[name] != null) {
      META_DIRECTIVES[name](this.builder.sheet, value)
    } else if (COMMENT_DIRECTIVES.has(name)) {
      if (value !== '') this.builder.addLine({ kind: 'comment', text: value })
    } else if (name === 'chorus') {
      repeatChorus(this.builder, value)
    } else if (!IGNORED_DIRECTIVES.has(name)) {
      this.warnings.push(`{${name}}`)
    }
  }

  /** `{start_of_chorus: …}`, `{eoc}`, also ChordPro 6's own environments (`{start_of_intro}`). */
  private sectionDirective(name: string, value: string): boolean {
    const known = SECTION_DIRECTIVES[name]
    const custom = /^start_of_(\w+)$/.exec(name)
    if (known != null || (custom != null && SKIPPED_BLOCKS[name] == null)) {
      const label =
        value || known?.label || custom![1].replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase())
      const kind =
        known?.kind === 'chorus' || known?.kind === 'bridge'
          ? known.kind
          : label
            ? kindOfLabel(label)
            : 'verse'
      this.builder.startSection(label, kind)
      this.inSection = true
      return true
    }
    if (
      SECTION_ENDS.has(name) ||
      (/^end_of_\w+$/.test(name) && !Object.values(SKIPPED_BLOCKS).includes(name))
    ) {
      this.inSection = false
      this.builder.paragraphBreak()
      return true
    }
    return false
  }
}

/** Reads ChordPro. Directives it doesn't know are skipped; `warnings` names the kinds. */
export function parseChordPro(text: string, warnings: string[] = []): ChordSheet {
  return new ChordProReader(warnings).read(text)
}

/** `{chorus}`: the last chorus again. */
function repeatChorus(builder: SheetBuilder, label: string): void {
  const chorus = [...builder.sheet.sections].reverse().find((section) => section.kind === 'chorus')
  if (chorus == null) {
    builder.addLine({ kind: 'comment', text: label || 'Chorus' })
    return
  }
  builder.startSection(label || chorus.label, 'chorus')
  for (const line of chorus.lines) builder.addLine(structuredClone(line))
  builder.paragraphBreak()
}

/** ChordPro if the text has directives or bracketed chords; otherwise chords over lyrics. */
export function looksLikeChordPro(text: string): boolean {
  if (/^\s*\{\s*[A-Za-z_]+\s*[:}\s]/m.test(text)) return true
  const bracketed = [...text.matchAll(/\[([^\]\n]{1,12})\]/g)].map((match) => match[1].trim())
  // "[Verse 1]" headings are plain-text sheets; "[Am]" inside lyrics is ChordPro.
  return bracketed.some((inner) => isChordName(inner))
}

/** Either kind of text, recognised by `looksLikeChordPro`. */
export function parseChordSheet(text: string, warnings: string[] = []): ChordSheet {
  return looksLikeChordPro(text) ? parseChordPro(text, warnings) : parseChordsOverLyrics(text)
}

// --- Writing ------------------------------------------------------------------------------

function directiveLine(name: string, value: string | number): string {
  return `{${name}: ${String(value).replace(/[{}]/g, '')}}`
}

function sectionDirective(section: SheetSection): [string, string] | null {
  if (section.kind === 'chorus') return ['start_of_chorus', 'end_of_chorus']
  if (section.kind === 'bridge') return ['start_of_bridge', 'end_of_bridge']
  // An unnamed paragraph is a verse without a label: no environment needed. Intros, solos
  // and the like are labelled verses (read back by their label).
  if (section.label) return ['start_of_verse', 'end_of_verse']
  return null
}

function headerLines(sheet: ChordSheet): string[] {
  const fields: [string, string | number | null][] = [
    ['title', sheet.title],
    ['subtitle', sheet.subtitle],
    ['artist', sheet.artist],
    ['key', sheet.key],
    ['capo', sheet.capo > 0 ? sheet.capo : null],
    ['tempo', sheet.tempo != null ? Math.round(sheet.tempo) : null],
    ['time', sheet.time],
  ]
  return fields
    .filter(([, value]) => value != null && value !== '')
    .map(([name, value]) => directiveLine(name, value!))
}

function sectionLines(section: SheetSection): string[] {
  const out: string[] = []
  const environment = sectionDirective(section)
  if (environment != null)
    out.push(section.label ? `{${environment[0]}: ${section.label}}` : `{${environment[0]}}`)
  for (const line of section.lines) {
    out.push(line.kind === 'comment' ? directiveLine('comment', line.text) : chordProLine(line.segments))
  }
  if (environment != null) out.push(`{${environment[1]}}`)
  return out
}

/** Writes ChordPro: metadata directives, then the sections as labelled environments. */
export function writeChordPro(sheet: ChordSheet): string {
  const out = headerLines(sheet)
  for (const section of sheet.sections) {
    if (out.length > 0) out.push('')
    out.push(...sectionLines(section))
  }
  return `${out.join('\n')}\n`
}

function chordProLine(segments: SheetSegment[]): string {
  return segments
    .map((segment) => (segment.chord != null ? `[${segment.chord}]` : '') + segment.text)
    .join('')
}

/**
 * A lyric line as two text lines, chords above the syllables they fall on (monospaced).
 * A chord longer than its words pushes the lyric apart with spaces (or a dash inside a word).
 */
export function chordsOverLyrics(segments: SheetSegment[]): { chords: string; lyrics: string } {
  let chords = ''
  let lyrics = ''
  segments.forEach((segment, i) => {
    if (segment.chord != null) {
      // One space at least between two chords.
      if (chords.length > lyrics.length) lyrics = lyrics.padEnd(chords.length, ' ')
      chords = chords.padEnd(lyrics.length, ' ') + segment.chord
      if (chords.length > 0 && segment.text === '' && i + 1 < segments.length) chords += ' '
    }
    let text = segment.text
    const next = segments[i + 1]
    const room = chords.length + 1 - (lyrics.length + text.length)
    if (next?.chord != null && room > 0) {
      const inWord = /\S$/.test(text) && /^\S/.test(next.text)
      text += inWord ? ' '.repeat(room - 1) + '-' : ' '.repeat(room)
      if (inWord && room === 1) text = text.slice(0, -1) + '-'
    }
    lyrics += text
  })
  return { chords: chords.replace(/\s+$/, ''), lyrics: lyrics.replace(/\s+$/, '') }
}

/** The sheet as plain "chords over lyrics" text (the clipboard and .txt form). */
export function writeChordsOverLyrics(sheet: ChordSheet): string {
  const out: string[] = []
  const head = [sheet.title, sheet.artist].filter(Boolean).join(' - ')
  if (head) out.push(head, '')
  const info = [sheet.key && `Key: ${sheet.key}`, sheet.capo > 0 && `Capo ${sheet.capo}`].filter(Boolean)
  if (info.length > 0) out.push(...(info as string[]), '')
  for (const section of sheet.sections) {
    if (section.label) out.push(`[${section.label}]`)
    for (const line of section.lines) {
      if (line.kind === 'comment') {
        out.push(`(${line.text})`)
        continue
      }
      const { chords, lyrics } = chordsOverLyrics(line.segments)
      if (chords.trim() !== '') out.push(chords)
      if (lyrics.trim() !== '') out.push(lyrics)
    }
    out.push('')
  }
  return `${out.join('\n').replace(/\n+$/, '')}\n`
}

// --- Using a sheet ------------------------------------------------------------------------

/** The chord names in order of first appearance. */
export function sheetChords(sheet: ChordSheet): string[] {
  const seen = new Set<string>()
  for (const section of sheet.sections)
    for (const line of section.lines)
      if (line.kind === 'lyrics')
        for (const segment of line.segments)
          if (segment.chord != null && !NO_CHORD.test(segment.chord)) seen.add(segment.chord)
  return [...seen]
}

/** Every chord moved by `semitones` (flats when the result reads better with them). */
export function transposeSheet(sheet: ChordSheet, semitones: number, flats: boolean): ChordSheet {
  if (semitones % 12 === 0) return sheet
  const move = (name: string) => (NO_CHORD.test(name) ? name : transposeChordName(name, semitones, flats))
  return {
    ...sheet,
    key: sheet.key ? move(sheet.key) : '',
    sections: sheet.sections.map((section) => ({
      ...section,
      lines: section.lines.map((line) =>
        line.kind === 'comment'
          ? line
          : {
              kind: 'lyrics' as const,
              segments: line.segments.map((segment) => ({
                ...segment,
                chord: segment.chord == null ? null : move(segment.chord),
              })),
            },
      ),
    })),
  }
}

/** The sheet's lines and chords counted, for a short summary ("3 sections, 24 lines, 5 chords"). */
export function sheetSummary(sheet: ChordSheet): { sections: number; lines: number; chords: number } {
  let lines = 0
  for (const section of sheet.sections) lines += section.lines.filter((line) => line.kind === 'lyrics').length
  return { sections: sheet.sections.length, lines, chords: sheetChords(sheet).length }
}
