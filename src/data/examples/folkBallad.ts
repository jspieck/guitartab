import { BASS, GUITAR } from '../songBuilder'
import {
  arrange,
  type Arrangement,
  COLORS,
  DRUM_STRINGS,
  drumBar,
  type DrumGrid,
  line,
  type PartTrack,
  type Section,
  times,
} from '../songNotation'

/**
 * "Letters to the Lighthouse": a quiet folk song in C, 100 BPM, written for SereneTab. Travis
 * picking throughout; second guitar, harmonica and fiddle take turns with the tune.
 *
 *   Verse   | C | G/B | Am | F | C | G | F | C |     Chorus  | F | C | G | Am | F | C | G | C |
 *   Bridge  | Am | Em | F | C | Am | D7 | G | G7 |
 */

const VIOLIN = [55, 62, 69, 76]
const CELLO = [36, 43, 50, 57]
const SHAPES = {
  C: 'x32010',
  'G/B': 'x20003',
  Am: 'x02210',
  F: 'xx3211',
  G: '320003',
  Em: '022000',
  D7: 'xx0212',
  G7: '320001',
}
const VERSE = ['C', 'G/B', 'Am', 'F', 'C', 'G', 'F', 'C']
const CHORUS = ['F', 'C', 'G', 'Am', 'F', 'C', 'G', 'C']
const BRIDGE = ['Am', 'Em', 'F', 'C', 'Am', 'D7', 'G', 'G7']

const gtr = (text: string) => line(GUITAR, text, { shapes: SHAPES })
const second = (text: string, position = 8) => line(GUITAR, text, { position })
const harmonica = (text: string) => line(GUITAR, text)
const fiddle = (text: string) => line(VIOLIN, text, { position: 0 })
const cello = (text: string) => line(CELLO, text, { position: 0 })
const bass = (text: string) => line(BASS, text, { position: 0 })

/** The thumb keeps the beat on the low strings, the fingers fill in between. */
const travis = (chords: string[]) =>
  chords
    .map((chord, i) =>
      i % 2 === 0
        ? `[${chord}] q:R+1r e:4r e:2r e:Rr e:3r e:4r e:1r`
        : `[${chord}] e:Rr e:2r e:4r e:1r e:Rr e:2r e:4r e:3r`,
    )
    .join('|')
const strummed = (chords: string[]) => chords.map((chord) => `[${chord}] q:R! q:D e:d e:U e:D e:U`).join('|')

const VERSE_TUNE = `
  q:- e:G4 e:A4 q.:G4 e:E4 | h.:D4~ e:C4 e:D4 | q:E4 e:E4 e:G4 q.:A4 e:G4 | h.:A4~ q:- |
  q:- e:G4 e:A4 q.:C5 e:A4 | h.:B4~ e:A4 e:G4 | q:A4 e:G4 e:F4 q:E4 q:D4 | h.:C4~ q:-`
const CHORUS_TUNE = `
  q.:C5 e:A4 q:C5 q:D5 | q.:E5 e:D5 h:C5~ | q.:D5 e:B4 q:D5 q:E5 | q.:C5 e:B4 h:A4~ |
  q.:C5 e:A4 q:C5 q:F5 | q.:E5 e:D5 q:C5 e:G4 e:A4 | q:B4 e:C5 e:D5 q.:B4 e:G4 | h.:C5~ q:-`
const CHORUS_BELOW = `
  q.:A4 e:F4 q:A4 q:A4 | q.:C5 e:B4 h:G4~ | q.:B4 e:G4 q:B4 q:B4 | q.:A4 e:G4 h:E4~ |
  q.:A4 e:F4 q:A4 q:A4 | q.:C5 e:B4 q:G4 e:E4 e:E4 | q:G4 e:A4 e:B4 q.:G4 e:D4 | h.:E4~ q:-`
const BRIDGE_TUNE = `
  h:A4 q:C5 q:E5 | h.:B4~ q:G4 | h:A4 q:F4 q:A4 | h.:G4~ q:- |
  h:A4 q:C5 q:E5 | h:F#5 q:E5 q:D5 | h.:D5~ q:B4 | h:D5 h:F5~`

const CELLO_VERSE = '<p> w:E3< | w:D3 | w:C3 | w:C3 | w:E3 | w:D3 | h:C3 h:D3 | w:E3'
const CELLO_CHORUS = '<mp> w:F3 | w:G3 | w:G3 | w:E3 | w:F3 | h:G3 h:E3 | h:D3 h:F3 | w:E3'
const CELLO_BRIDGE = '<mp> w:A2 | w:B2 | w:C3 | w:E3 | w:A2 | w:C3 | h:B2 h:D3 | h:F3 h:D3'

const BASS_LINE: Record<string, string> = {
  C: 'h:C2 h:G1',
  'G/B': 'h:B1 h:G1',
  Am: 'h:A1 h:E1',
  F: 'h:F1 h:C2',
  G: 'h:G1 h:B1',
  Em: 'h:E1 h:B1',
  D7: 'h:D2 h:F#1',
  G7: 'h:G1 h:B1',
}
const low = (chords: string[]) => bass(`<mp> ${chords.map((chord) => BASS_LINE[chord]).join('|')}`)

const soft = (more: DrumGrid = {}) =>
  drumBar(
    { kick: 'x... .... x.x. ....', stick: '.... x... .... x...', tambourine: '..o. ..o. ..o. ..o.', ...more },
    { dynamic: 'p' },
  )
const full = (more: DrumGrid = {}) =>
  drumBar(
    { kick: 'x... ..x. x... ....', snare: '.... x... .... x...', tambourine: 'x.x. x.x. x.x. x.x.', ...more },
    { dynamic: 'mp' },
  )
const turn = () => full({ snare: '.... x... ..x. x.xx', floor: '.... .... x... ....' })
const softly = times(8, [soft()])
const fully = [...times(7, [full()]), turn()]

type Part = 'guitar' | 'second' | 'harmonica' | 'fiddle' | 'cello' | 'bass' | 'percussion'

const TRACKS: Record<Part, PartTrack> = {
  guitar: {
    name: 'Acoustic Guitar',
    strings: GUITAR,
    program: 25,
    color: COLORS.green,
    mix: { volume: 108, balance: 42, reverb: 18 },
  },
  second: {
    name: 'Second Guitar',
    strings: GUITAR,
    program: 25,
    color: COLORS.orange,
    mix: { volume: 110, balance: 88, reverb: 26 },
  },
  harmonica: {
    name: 'Harmonica',
    strings: GUITAR,
    program: 22,
    color: COLORS.purple,
    mix: { volume: 92, balance: 70, reverb: 34 },
  },
  fiddle: {
    name: 'Fiddle',
    strings: VIOLIN,
    program: 40,
    color: COLORS.red,
    mix: { volume: 70, balance: 96, reverb: 36 },
  },
  cello: {
    name: 'Cello',
    strings: CELLO,
    program: 42,
    color: COLORS.red,
    mix: { volume: 54, balance: 30, reverb: 36 },
  },
  bass: {
    name: 'Upright Bass',
    strings: BASS,
    program: 32,
    color: COLORS.blue,
    mix: { volume: 88, balance: 62, reverb: 8 },
  },
  percussion: {
    name: 'Percussion',
    strings: DRUM_STRINGS,
    program: 0,
    drums: true,
    color: COLORS.grey,
    mix: { volume: 62, balance: 63, reverb: 22 },
  },
}

const SECTIONS: Section<Part>[] = [
  {
    marker: 'Intro',
    bars: 4,
    bpm: 100,
    parts: { guitar: gtr(`<mp> {Travis picking} ${travis(['C', 'G/B', 'Am', 'F'])}`) },
  },
  {
    marker: 'Verse 1',
    bars: 8,
    parts: { guitar: gtr(`<mp> ${travis(VERSE)}`), second: second(`<mf> ${VERSE_TUNE}`, 3) },
  },
  {
    marker: 'Verse 2',
    bars: 8,
    parts: {
      guitar: gtr(`<mp> ${travis(VERSE)}`),
      harmonica: harmonica(`<mf> ${VERSE_TUNE}`),
      cello: cello(CELLO_VERSE),
      bass: low(VERSE),
      percussion: softly,
    },
  },
  {
    marker: 'Chorus',
    bars: 8,
    parts: {
      guitar: gtr(`<mf> ${travis(CHORUS)}`),
      second: gtr(`<mp> ${strummed(CHORUS)}`),
      harmonica: harmonica(`<mf> ${CHORUS_TUNE}`),
      cello: cello(CELLO_CHORUS),
      bass: low(CHORUS),
      percussion: fully,
    },
  },
  {
    marker: 'Verse 3',
    bars: 8,
    parts: {
      guitar: gtr(`<mp> ${travis(VERSE)}`),
      fiddle: fiddle(`<mf> ${VERSE_TUNE}`),
      second: second(
        `<p> w:- | h:- e:B4r e:D5r q:G4r | w:- | h:- e:C5r e:A4r q:F4r |
         w:- | h:- e:B4r e:D5r q:G4r | w:- | h:- e:G4r e:C5r q:E5r`,
      ),
      cello: cello(CELLO_VERSE),
      bass: low(VERSE),
      percussion: softly,
    },
  },
  {
    marker: 'Bridge',
    bars: 8,
    parts: {
      guitar: gtr(`<mf> ${travis(BRIDGE)}`),
      fiddle: fiddle(`<mf> ${BRIDGE_TUNE}`),
      cello: cello(CELLO_BRIDGE),
      bass: low(BRIDGE),
      percussion: [...times(6, [soft()]), full(), turn()],
    },
  },
  {
    marker: 'Chorus, quiet',
    bars: 8,
    parts: {
      guitar: gtr(`<p> ${travis(CHORUS)}`),
      second: second(`<mp> ${CHORUS_TUNE}`),
      percussion: [...times(7, [drumBar({})]), drumBar({ floor: 'x.x. x.x. xxxx xxxx' }, { dynamic: 'p' })],
    },
  },
  {
    marker: 'Chorus, all',
    bars: 8,
    parts: {
      guitar: gtr(`<mf> ${travis(CHORUS)}`),
      second: gtr(`<mf> ${strummed(CHORUS)}`),
      harmonica: harmonica(`<f> ${CHORUS_TUNE}`),
      fiddle: fiddle(`<mf> ${CHORUS_BELOW}`),
      cello: cello(CELLO_CHORUS),
      bass: low(CHORUS),
      percussion: fully,
    },
  },
  {
    marker: 'Outro',
    bars: 5,
    bpm: 92,
    parts: {
      guitar: gtr(`<p> ${travis(['F', 'C', 'G'])} | [C] q:R+1r e:4r e:2r h:3r | {slow strum} [C] w:Dr`),
      second: second(
        '<mp> q.:C5 e:A4 q:C5 q:D5 | q.:E5 e:D5 q:C5 e:G4 e:A4 | q:B4 e:C5 e:D5 h:B4 | w:C5~ | w:-',
      ),
      cello: cello('<p> w:F3 | w:E3 | w:D3 | w:E3~ | w:='),
      bass: bass('<p> w:F1 | w:C2 | w:G1 | w:C2 | w:='),
    },
  },
]

export function buildFolkBallad(): Arrangement {
  return arrange<Part>(
    { title: 'Letters to the Lighthouse', subtitle: 'Fingerpicked folk song in C' },
    { fifths: 0 },
    TRACKS,
    SECTIONS,
  )
}
