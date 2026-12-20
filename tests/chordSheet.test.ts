import { describe, expect, it } from 'vitest'
import {
  chordsOverLyrics,
  isChordLine,
  isChordName,
  looksLikeChordPro,
  parseChordPro,
  parseChordSheet,
  parseChordsOverLyrics,
  sectionHeading,
  sheetChords,
  transposeSheet,
  writeChordPro,
  writeChordsOverLyrics,
  type ChordSheet,
} from '../src/services/chordSheet/sheetModel'
import { buildSongFromSheet, readableChord } from '../src/services/chordSheet/songFromSheet'
import { sheetFromSong, type SongSource } from '../src/services/chordSheet/sheetFromSong'
import { buildSheetPdf, layoutSheetPages, pdfString, wrapPair } from '../src/services/chordSheet/sheetPdf'
import { songInvariantProblems } from '../src/utils/songInvariants'
import type { GpifSong } from '../src/services/import/songData'

const CHORDPRO = `{title: Morning Road}
{artist: The Testers}
{key: G}
{capo: 2}
{tempo: 96}
# a comment line

{start_of_verse: Verse 1}
[G]Walking down the [C]morning road
The [D]sun is beau[Em]tiful
{end_of_verse}

{soc}
[C]Sing it [G]out
{eoc}
{c: Twice}
{chorus}
`

const PLAIN = `Morning Road - The Testers

[Verse 1]
G                C
Walking down the morning road
    D          Em
The sun is beautiful

Chorus:
C        G
Sing it out

| G  C | D |
`

const toSource = (song: GpifSong): SongSource => ({
  measures: song.measures,
  measureMeta: song.measureMeta,
  tracks: song.tracks,
  title: song.description.title ?? '',
  subtitle: song.description.subtitle ?? '',
  artist: song.description.artist ?? '',
  bpm: song.bpm,
})

describe('chord names and lines', () => {
  it('knows chord names and keeps lyric words out', () => {
    for (const chord of [
      'C',
      'Am',
      'F#m7b5',
      'Bb',
      'Cmaj7',
      'Dsus4',
      'G/B',
      'Am(add9)',
      'E7#9',
      'C°',
      'N.C.',
    ])
      expect(isChordName(chord), chord).toBe(true)
    for (const word of ['a', 'Add', 'Bad', 'Dad', 'Hello', 'Be', 'H', 'c'])
      expect(isChordName(word), word).toBe(false)
  })

  it('tells chord lines from lyric lines', () => {
    expect(isChordLine('G    C   D')).toBe(true)
    expect(isChordLine('| G  C | D | x2')).toBe(true)
    expect(isChordLine('A man walks in')).toBe(false)
    expect(isChordLine('   ')).toBe(false)
  })

  it('reads section headings', () => {
    expect(sectionHeading('[Verse 1]')).toBe('Verse 1')
    expect(sectionHeading('Chorus:')).toBe('Chorus')
    expect(sectionHeading('(Bridge)')).toBe('Bridge')
    expect(sectionHeading('Chorus line of the song')).toBeNull()
    expect(sectionHeading('[Am]')).toBeNull()
  })

  it('reads names the voicing tables know from longer ones', () => {
    expect(readableChord('Cmaj7#11')?.quality).toBe('major7')
    expect(readableChord('Am(add9)')?.root).toBe(9)
    expect(readableChord('G/B')?.bass).toBe(11)
    expect(readableChord('Hm')).toBeNull()
  })
})

describe('reading chord sheets', () => {
  it('reads ChordPro: metadata, sections, chords inside words, comments, chorus repeats', () => {
    const warnings: string[] = []
    const sheet = parseChordPro(CHORDPRO, warnings)
    expect(warnings).toEqual([])
    expect(sheet).toMatchObject({
      title: 'Morning Road',
      artist: 'The Testers',
      key: 'G',
      capo: 2,
      tempo: 96,
    })
    expect(sheet.sections.map((s) => [s.label, s.kind])).toEqual([
      ['Verse 1', 'verse'],
      ['Chorus', 'chorus'],
      ['', 'verse'],
      ['Chorus', 'chorus'],
    ])
    expect(sheet.sections[0].lines[1]).toEqual({
      kind: 'lyrics',
      segments: [
        { chord: null, text: 'The ' },
        { chord: 'D', text: 'sun is beau' },
        { chord: 'Em', text: 'tiful' },
      ],
    })
    expect(sheet.sections[2].lines[0]).toEqual({ kind: 'comment', text: 'Twice' })
    expect(sheet.sections[3].lines).toEqual(sheet.sections[1].lines)
  })

  it('names what it skipped', () => {
    const warnings: string[] = []
    const sheet = parseChordPro(
      '{title: X}\n{start_of_tab}\ne|--3--|\n{end_of_tab}\n{x_custom: 1}\n[C]la',
      warnings,
    )
    expect(warnings).toEqual(['tab blocks', '{x_custom}'])
    expect(sheet.sections).toHaveLength(1)
  })

  it('reads chords over lyrics by column', () => {
    const sheet = parseChordsOverLyrics(PLAIN)
    expect(sheet.title).toBe('Morning Road')
    expect(sheet.artist).toBe('The Testers')
    expect(sheet.sections.map((s) => s.label)).toEqual(['Verse 1', 'Chorus', ''])
    expect(sheet.sections[0].lines[0]).toEqual({
      kind: 'lyrics',
      segments: [
        { chord: 'G', text: 'Walking down the ' },
        { chord: 'C', text: 'morning road' },
      ],
    })
    expect(sheet.sections[0].lines[1]).toMatchObject({
      segments: [{ chord: null, text: 'The ' }, { chord: 'D' }, { chord: 'Em' }],
    })
    // A chord line without lyrics under it: chords alone, bar lines dropped.
    expect(sheet.sections[2].lines[0]).toEqual({
      kind: 'lyrics',
      segments: ['G', 'C', 'D'].map((chord) => ({ chord, text: '' })),
    })
    expect(sheetChords(sheet)).toEqual(['G', 'C', 'D', 'Em'])
  })

  it('moves a chord one letter into a word to the word, keeps syllable chords', () => {
    const sheet = parseChordsOverLyrics('C        G\nSing it out\n   C     D\nSing beautiful')
    const chords = sheet.sections[0].lines.map((line) => (line.kind === 'lyrics' ? line.segments : []))
    expect(chords[0][1]).toEqual({ chord: 'G', text: 'out' })
    expect(chords[1].map((segment) => segment.text)).toEqual(['Sin', 'g beau', 'tiful'])
  })

  it('picks the reader by what the text looks like', () => {
    expect(looksLikeChordPro(CHORDPRO)).toBe(true)
    expect(looksLikeChordPro('[C]Hello there')).toBe(true)
    expect(looksLikeChordPro(PLAIN)).toBe(false)
    expect(parseChordSheet(PLAIN).sections[0].label).toBe('Verse 1')
  })
})

describe('writing chord sheets', () => {
  it('ChordPro written and read again is the same sheet', () => {
    const sheet = parseChordPro(CHORDPRO)
    const again = parseChordPro(writeChordPro(sheet))
    expect(again).toEqual(sheet)
    expect(writeChordPro(sheet)).toContain('{start_of_chorus: Chorus}')
  })

  it('puts chords over the syllables they fall on', () => {
    const lineOf = (text: string) => {
      const line = parseChordPro(text).sections[0].lines[0]
      if (line.kind !== 'lyrics') throw new Error('lyrics expected')
      return chordsOverLyrics(line.segments)
    }
    expect(lineOf('[G]Walk on [C]by, beau[Em]tiful [Am7sus4]a')).toEqual({
      chords: 'G       C       Em    Am7sus4',
      lyrics: 'Walk on by, beautiful a',
    })
    // A long chord inside a word: the word is pulled apart with a dash before the next chord.
    const apart = lineOf('[Am7sus4]be[C]ing [G] [D]')
    expect(apart).toEqual({ chords: 'Am7sus4 C   G D', lyrics: 'be     -ing' })
  })

  it('plain text written and read again keeps chords and words', () => {
    const sheet = parseChordPro(CHORDPRO)
    const again = parseChordsOverLyrics(writeChordsOverLyrics(sheet))
    expect(sheetChords(again)).toEqual(sheetChords(sheet))
    expect(again.sections.map((s) => s.label)).toEqual(['Verse 1', 'Chorus', '', 'Chorus'])
    expect(again).toMatchObject({ title: 'Morning Road', artist: 'The Testers', key: 'G', capo: 2 })
  })

  it('transposes chords and the key, keeps N.C.', () => {
    const sheet = transposeSheet(parseChordPro('{key: G}\n[G]a [N.C.]b [D/F#]c'), 2, false)
    expect(sheet.key).toBe('A')
    expect(sheetChords(sheet)).toEqual(['A', 'E/G#'])
    expect(writeChordPro(sheet)).toContain('[N.C.]b')
  })
})

describe('sheet to song and back', () => {
  const build = (sheet: ChordSheet) => buildSongFromSheet(sheet)

  it('builds a strummed slash track with chords, diagrams, lyrics and markers', () => {
    const song = build(parseChordPro(CHORDPRO))
    expect(song.bpm).toBe(96)
    expect(song.tracks[0].capo).toBe(2)
    expect(song.measureMeta[0].keySignature).toBe(1)
    const bars = song.measures[0]
    expect(bars[0][0].every((beat) => beat.slash && beat.notes.some(Boolean))).toBe(true)
    expect(bars[0][0][0].chord).toMatchObject({ name: 'G', display: true })
    expect(bars[0][0][0].chord?.frets).toEqual([3, 0, 0, 0, 2, 3])
    expect(bars[0][0].map((beat) => beat.lyrics?.[0])).toEqual(['Walking', 'down', 'the', undefined])
    expect(song.measureMeta[0].marker?.text).toBe('Verse 1')
    expect(song.measureMeta.filter((meta) => meta.lineBreak).length).toBe(4)
    // "beau[Em]tiful": the syllable joins the next one.
    const syllables = bars.flatMap((bar) => bar[0].map((beat) => beat.lyrics?.[0]).filter(Boolean))
    expect(syllables).toContain('beau-')
  })

  it("uses eighths when the words don't fit on the beats", () => {
    const song = build(parseChordPro('[C]one two three four five six'))
    expect(song.measures[0]).toHaveLength(1)
    expect(song.measures[0][0][0].map((beat) => beat.duration)).toEqual(Array(8).fill('e'))
  })

  it('keeps 3/4 and strums N.C. muted', () => {
    const song = build(parseChordPro('{time: 3/4}\n[N.C.]Hey [G]you'))
    expect(song.measureMeta[0]).toMatchObject({ numerator: 3, denominator: 4 })
    expect(song.measures[0][0][0]).toHaveLength(3)
    expect(song.measures[0][0][0][0].notes.every((note) => note?.dead)).toBe(true)
    expect(song.measures[0][0][0][0].chord).toBeUndefined()
  })

  it('makes valid songs', () => {
    const song = build(parseChordsOverLyrics(PLAIN))
    expect(
      songInvariantProblems({ measures: song.measures, measureMeta: song.measureMeta, tracks: song.tracks }),
    ).toEqual([])
  })

  it('reads the song back into the same sheet', () => {
    // A comment goes back as the first line of the bar it was written before.
    const sheet = parseChordPro(CHORDPRO.replace('{c: Twice}\n', '').replace('{soc}', '{soc}\n{c: Loud}'))
    const back = sheetFromSong(toSource(build(sheet)))
    expect(back).toMatchObject({ title: 'Morning Road', artist: 'The Testers', key: 'G', capo: 2 })
    expect(writeChordPro({ ...back, time: '', tempo: sheet.tempo })).toBe(writeChordPro(sheet))
  })

  it('reads chords and lyrics from different tracks, a line per four bars', () => {
    const song = build(parseChordPro('[C]la la [G]la [Am]la [F]la [C]la'))
    // Move the lyrics to a second "vocal" track and drop the line starts.
    const vocal = song.measures[0].map((bar) =>
      bar.map((voice) => voice.map((beat) => ({ ...beat, chord: undefined }))),
    )
    const chords = song.measures[0].map((bar) =>
      bar.map((voice) => voice.map((beat) => ({ ...beat, lyrics: undefined }))),
    )
    const source = toSource(song)
    source.measures = [chords, vocal]
    source.tracks = [song.tracks[0], { ...song.tracks[0], capo: 0 }]
    source.measureMeta = song.measureMeta.map((meta) => ({ ...meta, lineBreak: undefined }))
    const sheet = sheetFromSong(source, { preferTrack: 1 })
    expect(
      sheet.sections[0].lines.map((line) =>
        line.kind === 'lyrics' ? line.segments.map((s) => s.chord) : [],
      ),
    ).toEqual([['C', 'G', 'Am', 'F'], ['C']])
    expect(writeChordPro(sheet)).toContain('[C]la la [G]la [Am]la [F]la')
  })

  it('refuses text without chords or lyrics', () => {
    expect(() => build(parseChordPro('{title: Empty}'))).toThrow(/no chords or lyrics/)
  })
})

describe('the song sheet PDF', () => {
  it('escapes text for the base fonts', () => {
    expect(pdfString('a (b) \\ c')).toBe('(a \\(b\\) \\\\ c)')
    expect(pdfString('Grüße – “x”')).toBe('(Gr\\374\\337e \\226 \\223x\\224)')
    expect(pdfString('日本')).toBe('(??)')
  })

  it('wraps long lines at a space without cutting a chord', () => {
    const pieces = wrapPair(`G${' '.repeat(21)}Cmaj7`, 'Walking down the long morning road', 22)
    expect(pieces).toEqual([
      { chords: 'G', lyrics: 'Walking down the long' },
      { chords: 'Cmaj7', lyrics: 'morning road' },
    ])
  })

  it('writes a PDF whose cross-reference table points at its objects', () => {
    const sheet = parseChordPro(CHORDPRO)
    const bytes = buildSheetPdf(sheet, {
      diagrams: [{ name: 'G', frets: [3, 2, 0, 0, 0, 3] }],
      info: 'Capo 2',
    })
    const text = new TextDecoder('latin1').decode(bytes)
    expect(text.startsWith('%PDF-1.4')).toBe(true)
    const xref = Number(/startxref\n(\d+)/.exec(text)![1])
    expect(text.slice(xref, xref + 4)).toBe('xref')
    const offsets = [...text.slice(xref).matchAll(/^(\d{10}) 00000 n $/gm)].map((match) => Number(match[1]))
    offsets.forEach((offset, i) => expect(text.slice(offset).startsWith(`${i + 1} 0 obj\n`)).toBe(true))
    expect(text).toContain('(Morning Road) Tj')
    expect(text).toContain('/BaseFont /Courier')
  })

  it('breaks long sheets onto more pages', () => {
    const many = Array.from({ length: 80 }, (_, i) => `[G]Line number ${i} of a long [C]song`).join('\n')
    expect(layoutSheetPages(parseChordPro(many))).toHaveLength(3)
  })
})
