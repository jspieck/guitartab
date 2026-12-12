/**
 * Chord names and chord progressions as typed in the Jam dialog (audit Big win 39). Pure.
 *
 *   Am F C G                 one chord per `barsPerChord` bars
 *   | Am | F | C G |         bar lines: each bar's chords share it equally
 *   | Am | % | F | G |       `%` repeats the bar before
 *   (Am F C G) x2  Am x2     `xN` repeats a group in brackets, a bar or a chord
 *   C/E  D7/F#               slash chords: the bass plays the note after the slash
 */

export const NOTE_NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'] as const

const LETTERS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }

/** Chord qualities by suffix: intervals above the root, in semitones. */
const QUALITIES: Record<string, { quality: ChordQuality; intervals: number[] }> = {
  '': { quality: 'major', intervals: [0, 4, 7] },
  M: { quality: 'major', intervals: [0, 4, 7] },
  maj: { quality: 'major', intervals: [0, 4, 7] },
  m: { quality: 'minor', intervals: [0, 3, 7] },
  min: { quality: 'minor', intervals: [0, 3, 7] },
  '-': { quality: 'minor', intervals: [0, 3, 7] },
  '5': { quality: 'power', intervals: [0, 7] },
  '7': { quality: 'dominant7', intervals: [0, 4, 7, 10] },
  '9': { quality: 'dominant7', intervals: [0, 4, 7, 10, 14] },
  '11': { quality: 'dominant7', intervals: [0, 4, 7, 10, 17] },
  '13': { quality: 'dominant7', intervals: [0, 4, 7, 10, 21] },
  maj7: { quality: 'major7', intervals: [0, 4, 7, 11] },
  M7: { quality: 'major7', intervals: [0, 4, 7, 11] },
  Δ: { quality: 'major7', intervals: [0, 4, 7, 11] },
  maj9: { quality: 'major7', intervals: [0, 4, 7, 11, 14] },
  m7: { quality: 'minor7', intervals: [0, 3, 7, 10] },
  min7: { quality: 'minor7', intervals: [0, 3, 7, 10] },
  '-7': { quality: 'minor7', intervals: [0, 3, 7, 10] },
  m9: { quality: 'minor7', intervals: [0, 3, 7, 10, 14] },
  m6: { quality: 'minor', intervals: [0, 3, 7, 9] },
  '6': { quality: 'major', intervals: [0, 4, 7, 9] },
  add9: { quality: 'major', intervals: [0, 4, 7, 14] },
  madd9: { quality: 'minor', intervals: [0, 3, 7, 14] },
  sus: { quality: 'sus4', intervals: [0, 5, 7] },
  sus4: { quality: 'sus4', intervals: [0, 5, 7] },
  sus2: { quality: 'sus2', intervals: [0, 2, 7] },
  '7sus4': { quality: 'sus4', intervals: [0, 5, 7, 10] },
  dim: { quality: 'diminished', intervals: [0, 3, 6] },
  '°': { quality: 'diminished', intervals: [0, 3, 6] },
  dim7: { quality: 'diminished', intervals: [0, 3, 6, 9] },
  '°7': { quality: 'diminished', intervals: [0, 3, 6, 9] },
  m7b5: { quality: 'halfDiminished', intervals: [0, 3, 6, 10] },
  ø: { quality: 'halfDiminished', intervals: [0, 3, 6, 10] },
  aug: { quality: 'augmented', intervals: [0, 4, 8] },
  '+': { quality: 'augmented', intervals: [0, 4, 8] },
}

export type ChordQuality =
  | 'major'
  | 'minor'
  | 'power'
  | 'dominant7'
  | 'major7'
  | 'minor7'
  | 'sus4'
  | 'sus2'
  | 'diminished'
  | 'halfDiminished'
  | 'augmented'

export interface ParsedChord {
  /** As typed (normalised: first letter upper case). */
  name: string
  /** Pitch class of the root, 0 = C. */
  root: number
  quality: ChordQuality
  /** Semitones above the root, root first. */
  intervals: number[]
  /** Pitch class the bass plays: the root, or the note after a slash. */
  bass: number
  /** The suffix as typed ("m7", "" for major). */
  suffix: string
}

/** One bar of a progression: its chords share it equally. */
export type ProgressionBar = ParsedChord[]

export interface ProgressionError {
  message: string
  /** Character offset of the problem in the text. */
  at: number
}

export interface ParsedProgression {
  bars: ProgressionBar[]
  errors: ProgressionError[]
}

function parseNote(text: string): { pc: number; rest: string } | null {
  const letter = LETTERS[text[0]?.toUpperCase() ?? '']
  if (letter == null) return null
  let pc = letter
  let index = 1
  while (text[index] === '#' || text[index] === 'b' || text[index] === '♯' || text[index] === '♭') {
    // "Bb" is B flat, but "Bbm" is too; a lone "b" after a letter is always a flat.
    pc += text[index] === '#' || text[index] === '♯' ? 1 : -1
    index += 1
  }
  return { pc: (pc + 12) % 12, rest: text.slice(index) }
}

/** A chord name ("Am7", "F#m7b5", "C/E"), or null when it isn't one. */
export function parseChordName(text: string): ParsedChord | null {
  const trimmed = text.trim()
  if (trimmed === '') return null
  const [main, bassText, ...more] = trimmed.split('/')
  if (more.length > 0) return null
  const root = parseNote(main)
  if (root == null) return null
  const known = QUALITIES[root.rest]
  if (known == null) return null
  let bass = root.pc
  if (bassText != null) {
    const parsedBass = parseNote(bassText)
    if (parsedBass == null || parsedBass.rest !== '') return null
    bass = parsedBass.pc
  }
  const name = trimmed[0].toUpperCase() + trimmed.slice(1)
  return {
    name,
    root: root.pc,
    quality: known.quality,
    intervals: [...known.intervals],
    bass,
    suffix: root.rest,
  }
}

interface Token {
  text: string
  at: number
}

function tokenize(text: string): Token[] {
  const tokens: Token[] = []
  // Bar lines and brackets are tokens of their own; commas and dashes between chords separate.
  const pattern = /\|+|[()[\]]|[^\s|()[\],]+/g
  for (const match of text.matchAll(pattern)) tokens.push({ text: match[0], at: match.index ?? 0 })
  return tokens
}

/** A node of the progression before repeats are unrolled. */
type Item =
  | { kind: 'chord'; chord: ParsedChord }
  | { kind: 'bar'; chords: ParsedChord[] }
  | { kind: 'group'; items: Item[] }

const REPEAT = /^[x×*](\d+)$/i
const MAX_BARS = 256

/** Reads the tokens into nested items; one method per kind of token. */
class ProgressionReader {
  readonly errors: ProgressionError[] = []
  private readonly stack: Item[][] = [[]]
  private readonly openedAt: number[] = []
  private inBar = false
  private barChords: ParsedChord[] = []
  private barStart = 0

  read(tokens: Token[]): Item[] {
    for (const { text, at } of tokens) this.token(text, at)
    this.closeBar()
    while (this.stack.length > 1) {
      this.error('A group "(" is not closed', this.openedAt.pop() ?? 0)
      this.closeGroup()
    }
    return this.stack[0]
  }

  private token(word: string, at: number): void {
    if (word.startsWith('|')) this.barLine(at)
    else if (word === '(' || word === '[') this.openGroup(at)
    else if (word === ')' || word === ']') this.endGroup(word, at)
    else if (word === '%') this.repeatBar(at)
    else if (REPEAT.test(word)) this.repeat(word, at)
    else if (word !== '-' && word !== '–') this.chord(word, at)
  }

  private top(): Item[] {
    return this.stack[this.stack.length - 1]
  }

  private error(message: string, at: number): void {
    this.errors.push({ message, at })
  }

  private closeBar(): void {
    if (this.inBar && this.barChords.length > 0) this.top().push({ kind: 'bar', chords: this.barChords })
    this.barChords = []
  }

  private closeGroup(): void {
    const items = this.stack.pop() ?? []
    this.top().push({ kind: 'group', items })
  }

  private barLine(at: number): void {
    this.closeBar()
    this.inBar = true
    this.barStart = at
  }

  private openGroup(at: number): void {
    this.closeBar()
    this.inBar = false
    this.stack.push([])
    this.openedAt.push(at)
  }

  private endGroup(word: string, at: number): void {
    this.closeBar()
    this.inBar = false
    if (this.stack.length === 1) {
      this.error(`"${word}" closes a group that wasn't opened`, at)
      return
    }
    this.openedAt.pop()
    this.closeGroup()
  }

  private repeat(word: string, at: number): void {
    // "| Am x2 |": repeat the bar so far.
    this.closeBar()
    const times = Number(REPEAT.exec(word)?.[1])
    const last = this.top().pop()
    if (last == null) {
      this.error(`"${word}" has nothing before it to repeat`, at)
    } else if (times < 1 || times > 64) {
      this.error(`Repeat ${word}: use x1 to x64`, at)
      this.top().push(last)
    } else {
      for (let i = 0; i < times; i += 1) this.top().push(last)
    }
  }

  private repeatBar(at: number): void {
    this.closeBar()
    const last = this.stack
      .map((items) => items[items.length - 1])
      .filter((item) => item != null)
      .pop()
    // A repeated group repeats only its last bar.
    if (last == null) this.error('"%" repeats the bar before, but there is none', at)
    else this.top().push(lastBarOf(last))
  }

  private chord(word: string, at: number): void {
    const chord = parseChordName(word)
    if (chord == null) {
      this.error(`"${word}" isn't a chord name I know`, at)
    } else if (this.inBar) {
      this.barChords.push(chord)
      if (this.barChords.length === 5) this.error('At most 4 chords in one bar', this.barStart)
    } else {
      this.top().push({ kind: 'chord', chord })
    }
  }
}

function unroll(items: Item[], barsPerChord: number, bars: ProgressionBar[]): void {
  for (const item of items) {
    if (bars.length > MAX_BARS) return
    if (item.kind === 'chord') {
      for (let i = 0; i < barsPerChord; i += 1) bars.push([item.chord])
    } else if (item.kind === 'bar') bars.push([...item.chords])
    else unroll(item.items, barsPerChord, bars)
  }
}

/**
 * Parses a progression. Without bar lines every chord lasts `barsPerChord` bars; with bar
 * lines each bar holds its chords. Mixing works too: chords outside bar lines get
 * `barsPerChord` bars each.
 */
export function parseProgression(text: string, barsPerChord = 1): ParsedProgression {
  const reader = new ProgressionReader()
  const items = reader.read(tokenize(text))
  const { errors } = reader
  const bars: ProgressionBar[] = []
  unroll(items, barsPerChord, bars)
  if (bars.length > MAX_BARS) {
    errors.push({ message: `That is more than ${MAX_BARS} bars`, at: 0 })
    bars.length = MAX_BARS
  }
  if (bars.length === 0 && errors.length === 0 && text.trim() !== '') {
    errors.push({ message: 'No chords found', at: 0 })
  }
  return { bars, errors }
}

function lastBarOf(item: Item): Item {
  if (item.kind !== 'group') return item
  const last = item.items[item.items.length - 1]
  return last == null ? item : lastBarOf(last)
}

/** Progression bars back as text with bar lines ("| Am | F | C G |"). */
export function formatProgression(bars: ProgressionBar[]): string {
  if (bars.length === 0) return ''
  return `| ${bars.map((bar) => bar.map((chord) => chord.name).join(' ')).join(' | ')} |`
}

/** The note name of a pitch class (flats for Eb, Ab, Bb; sharps for C# and F#). */
export function noteName(pc: number): string {
  return NOTE_NAMES[((pc % 12) + 12) % 12]
}

/** The 12-bar blues form in a key (dominant sevenths): I I I I IV IV I I V IV I V. */
export function twelveBarBlues(key: number): string {
  const I = `${noteName(key)}7`
  const IV = `${noteName(key + 5)}7`
  const V = `${noteName(key + 7)}7`
  return `| ${[I, I, I, I, IV, IV, I, I, V, IV, I, V].join(' | ')} |`
}

/**
 * Key signature (fifths, -6…6) and mode for a chord taken as the tonic: C → 0, Am → 0,
 * Bb → -2, F#m → 3.
 */
export function keyOfChord(chord: ParsedChord): { fifths: number; minor: boolean } {
  const minor = chord.quality === 'minor' || chord.quality === 'minor7' || chord.quality === 'halfDiminished'
  const major = minor ? (chord.root + 3) % 12 : chord.root
  let fifths = (major * 7) % 12
  if (fifths > 6) fifths -= 12
  return { fifths, minor }
}

/**
 * A progression from a song's chord names per bar (`beat.chord`, at most 4 a bar). A bar
 * without a chord keeps the one before; bars before the first chord take the first chord, so
 * the progression lines up with the song's bars.
 */
export function progressionFromChordNames(namesPerBar: string[][]): string {
  const first = namesPerBar.find((names) => names.length > 0)
  if (first == null) return ''
  let current = first[0]
  const bars = namesPerBar.map((names) => {
    if (names.length === 0) return current
    current = names[names.length - 1]
    return names.slice(0, 4).join(' ')
  })
  return `| ${bars.join(' | ')} |`
}
