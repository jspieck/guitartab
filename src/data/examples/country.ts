import { BASS, GUITAR } from '../songBuilder'
import {
  arrange,
  type Arrangement,
  drumBar,
  type DrumGrid,
  line,
  type PartTrack,
  type Section,
  times,
} from '../songNotation'
import { bassNotes, drumPart, each, lastHit, part } from './parts'

/**
 * "Gravel and Gold": country in G, 120 BPM, written for SereneTab. Bass note and strum, a train
 * beat on the snare, a twangy lead with double stops, and a fiddle.
 *
 *   Verse  | G | G | C | G | G | Em | A7 | D7 |     Chorus  | C | G | D7 | G | C | G | D7 | G |
 */

const VIOLIN = [55, 62, 69, 76]
const SHAPES = { G: '320003', C: 'x32010', Em: '022000', A7: 'x02020', D7: 'xx0212' }
const VERSE = ['G', 'G', 'C', 'G', 'G', 'Em', 'A7', 'D7']
const CHORUS = ['C', 'G', 'D7', 'G', 'C', 'G', 'D7', 'G']

const gtr = (text: string) => line(GUITAR, text, { shapes: SHAPES })
const lead = (text: string) => line(GUITAR, text)
const fiddle = (text: string) => line(VIOLIN, text, { position: 2 })
const piano = (text: string) => line(GUITAR, text)
const bass = (text: string) => line(BASS, text)

const strum = (chords: string[]) =>
  each(chords, (chord, i) => `[${chord}] q:R! e:D e:U q:d ${i % 2 === 0 ? 'e:D e:U' : 's:D s:U e:U'}`)
const twoBeat = (chords: string[]) =>
  each(chords, (chord, i) => {
    const { root, third, fifth } = bassNotes(chord)
    return i % 4 === 3 ? `q:${root} q:${root} q:${third} q:${fifth}` : `h:${root} h:${fifth}`
  })
const VOICES: Record<string, string> = {
  G: 'B3+D4+G4',
  C: 'C4+E4+G4',
  Em: 'B3+E4+G4',
  A7: 'C#4+E4+G4',
  D7: 'C4+D4+F#4',
}
const offBeats = (chords: string[]) =>
  each(
    chords,
    (chord) =>
      `e:- e:${VOICES[chord]}. e:- e:${VOICES[chord]}. e:- e:${VOICES[chord]}. e:- e:${VOICES[chord]}.`,
  )

const VERSE_TUNE = `
  q:D4 e:G4 e:A4 q.:B4 e:A4 | q:G4 e:E4 e:D4 h:G4~ | q:E4 e:G4 e:A4 q.:C5 e:A4 | q:G4 e:E4 e:D4 h:B4~ |
  q:D4 e:G4 e:A4 q.:B4 e:D5 | q:B4 e:A4 e:G4 h:E4~ | q:A4 e:C#5 e:B4 q:A4 q:G4 | h:A4 q:F#4 q:D4`
const CHORUS_TUNE = `
  q.:E5 e:D5 q:C5 q:D5 | q:B4 e:A4 e:G4 h:D5~ | q.:D5 e:C5 q:A4 q:F#4 | h.:B4~ e:C5 e:D5 |
  q.:E5 e:D5 q:C5 q:E5 | q:D5 e:B4 e:D5 h:G5~ | q:F#5 e:E5 e:D5 q:C5 q:A4 | h.:G4~ q:-`
const CHORUS_BELOW = `
  q.:C5 e:B4 q:G4 q:B4 | q:G4 e:F#4 e:D4 h:B4~ | q.:A4 e:A4 q:F#4 q:D4 | h.:G4~ e:A4 e:B4 |
  q.:C5 e:B4 q:G4 q:C5 | q:B4 e:G4 e:B4 h:D5~ | q:D5 e:C5 e:B4 q:A4 q:F#4 | h.:D4~ q:-`
const LICKS = `
  <mp> w:- | h:- e:- s:A#4h s:B4 e:D5 e:B4 | w:- | h:- e:- s:F4h s:F#4 e:G4 e:B4 |
  w:- | h:- e:G4 e:B4 q:E5~ | w:- | h:- s:A4 s:B4 s:C5 s:C#5 q:D5`
const TELE_SOLO = `
  <f> {chicken picking} e:-  s:A#4h s:B4 e:D5. e:E5. s:G5h s:E5 e:D5. e:B4. e:D5 | s:A#4h s:B4 e:G4 s:E4h s:D4 e:B3 q:D4 q:G4~ |
  e:- s:D#4h s:E4 e:G4. e:A4. s:C5h s:A4 e:G4. e:E4. e:G4 | q:B4v~ e:A4 e:G4 h:D4+G4 |
  s:D5 s:B4 s:G4 s:B4 s:D5 s:B4 s:E5 s:D5 q:B4 e:A#4h e:B4 | e:G4 e:E4 e:G4 e:B4 q:E5~ q:D5 |
  {double stops} e:C#5+E5 e:E5+G5 q:C#5+E5 e:A4+C#5 e:C#5+E5 q:A4+C#5 | e:F#4 e:A4 e:C5 e:D5 q:F#5~ q:D5`
const FIDDLE_SOLO = `
  <f> {fiddle} e:B4 e:D5 e:G5 e:D5 e:B4 e:D5 e:E5 e:D5 | e:B4 e:A4 e:G4 e:A4 q:B4 q:D5 |
  e:C5 e:E5 e:G5 e:E5 e:C5 e:E5 e:G5 e:E5 | q:D5/ e:B4 e:A4 h:G4+D5 |
  e:B4 e:D5 e:G5 e:D5 e:B4 e:D5 e:G5 e:A5 | q:B5/ e:G5 e:E5 h:B4 |
  e:C#5 e:E5 e:G5 e:E5 e:C#5 e:E5 e:A5 e:G5 | q:F#5 e:E5 e:D5 e:C5 e:A4 q:F#4`

const train = (more: DrumGrid = {}, dynamic = 'mp') =>
  drumBar({ snare: 'ooXo ooXo ooXo ooXo', kick: 'x... x... x... x...', ...more }, { dynamic })
const turn = () => train({ snare: 'ooXo ooXo xxXx XxXX' }, 'mf')
const eight = (dynamic = 'mp') => [
  ...times(3, [train({}, dynamic)]),
  train({ snare: 'ooXo ooXo ooXo oXXo' }, dynamic),
  ...times(3, [train({}, dynamic)]),
  turn(),
]

type Part = 'acoustic' | 'lead' | 'fiddle' | 'piano' | 'bass' | 'drums'

const TRACKS: Record<Part, PartTrack> = {
  acoustic: part('Acoustic Guitar', GUITAR, 25, 'green', [96, 34, 12]),
  lead: part('Lead Guitar', GUITAR, 27, 'red', [118, 78, 24]),
  fiddle: part('Fiddle', VIOLIN, 110, 'orange', [96, 52, 30]),
  piano: part('Honky-tonk Piano', GUITAR, 3, 'purple', [56, 100, 16]),
  bass: part('Upright Bass', BASS, 32, 'blue', [96, 62, 6]),
  drums: drumPart(60, 10),
}

const verse = {
  marker: 'Verse',
  bars: 8,
  parts: {
    acoustic: gtr(`<mp> ${strum(VERSE)}`),
    lead: lead(`<mf> ${VERSE_TUNE}`),
    bass: bass(`<mf> ${twoBeat(VERSE)}`),
    drums: eight(),
  },
}
const fiddleVerse = {
  ...verse,
  parts: {
    ...verse.parts,
    lead: lead(LICKS),
    fiddle: fiddle(`<mf> ${VERSE_TUNE}`),
    piano: piano(`<mp> ${offBeats(VERSE)}`),
  },
}
const chorus = {
  marker: 'Chorus',
  bars: 8,
  parts: {
    acoustic: gtr(`<mf> ${strum(CHORUS)}`),
    lead: lead(`<f> ${CHORUS_TUNE}`),
    fiddle: fiddle(`<mf> ${CHORUS_BELOW}`),
    piano: piano(`<mp> ${offBeats(CHORUS)}`),
    bass: bass(`<f> ${twoBeat(CHORUS)}`),
    drums: eight('mf'),
  },
}
const solo = (marker: string, who: 'lead' | 'fiddle') => ({
  marker,
  bars: 8,
  parts: {
    acoustic: gtr(`<mf> ${strum(VERSE)}`),
    ...(who === 'lead' ? { lead: lead(TELE_SOLO) } : { fiddle: fiddle(FIDDLE_SOLO) }),
    piano: piano(`<mp> ${offBeats(VERSE)}`),
    bass: bass(`<f> ${twoBeat(VERSE)}`),
    drums: eight('mf'),
  },
})

const SECTIONS: Section<Part>[] = [
  {
    marker: 'Intro',
    bars: 4,
    bpm: 120,
    parts: {
      acoustic: gtr(`<mp> ${strum(['C', 'G', 'D7', 'G'])}`),
      lead: lead('<mf> w:- | w:- | e:D4 e:F#4 e:A4 e:C5 q:D5 e:C5 e:A4 | s:A#4h s:B4 e:G4 q:G4 h:-'),
      bass: bass(`<mp> ${twoBeat(['C', 'G', 'D7', 'G'])}`),
      drums: [train(), train(), train(), turn()],
    },
  },
  verse,
  chorus,
  fiddleVerse,
  chorus,
  solo('Guitar solo', 'lead'),
  solo('Fiddle solo', 'fiddle'),
  chorus,
  {
    marker: 'Ending',
    bars: 3,
    parts: {
      acoustic: gtr('<mf> [D7] q:R! e:D e:U q:d e:D e:U | [G] q:R! q:D! h:- | [G] w:Dr'),
      lead: lead(
        '<f> q:F#5 e:E5 e:D5 q:C5 q:A4 | s:A#4h s:B4 e:D5 e:E5 e:D5 e:B4 e:A4 e:G4 e:D4 | w:G4+B4+D5r',
      ),
      fiddle: fiddle('<mf> q:D5 e:C5 e:B4 q:A4 q:F#4 | q:G4 q:B4 h:- | w:G4+D5'),
      bass: bass('<f> h:D2 h:A1 | q:G1 q:B1 q:D2 q:F#1 | w:G1'),
      drums: [train({}, 'mf'), turn(), lastHit('mf')],
    },
  },
]

export function buildCountry(): Arrangement {
  return arrange<Part>(
    { title: 'Gravel and Gold', subtitle: 'Country in G' },
    { fifths: 1 },
    TRACKS,
    SECTIONS,
  )
}
