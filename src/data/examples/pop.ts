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
 * "Summer on Repeat": pop in D, 116 BPM, written for SereneTab. Muted guitar arpeggios and a
 * synth hook; the bridge lifts the last chorus a whole step up to E.
 *
 *   Verse       | Bm | G | D | A |            Pre-chorus  | Em | Bm | G | A |
 *   Chorus      | D | A | Bm | G | D | A | G | A |
 *   Bridge      | Em | F#m | G | A | Em | F#m | G | B |
 */

const SHAPES = {
  Bm: 'x24432',
  G: '320003',
  D: 'xx0232',
  A: 'x02220',
  Em: '022000',
  'F#m': '244222',
  B: 'x24442',
  E: '022100',
  'C#m': 'x46654',
}
/** The last chorus: the same song two frets up. */
const UP: Record<string, string> = { D: 'E', A: 'B', Bm: 'C#m', G: 'A' }
const VERSE = ['Bm', 'G', 'D', 'A', 'Bm', 'G', 'D', 'A']
const PRE = ['Em', 'Bm', 'G', 'A']
const CHORUS = ['D', 'A', 'Bm', 'G', 'D', 'A', 'G', 'A']
const BRIDGE = ['Em', 'F#m', 'G', 'A', 'Em', 'F#m', 'G', 'B']
const LAST_CHORUS = CHORUS.map((chord) => UP[chord])

const gtr = (text: string) => line(GUITAR, text, { shapes: SHAPES })
const synth = (text: string, transpose = 0) => line(GUITAR, text, { transpose })
const keys = (text: string) => line(GUITAR, text)
const bass = (text: string) => line(BASS, text)
const each = (chords: string[], play: (chord: string, i: number) => string) => chords.map(play).join('|')

/** Muted eighths across the shape; the last one opens up. */
const plucked = (chords: string[]) =>
  each(chords, (chord) => `[${chord}] e:Rp e:3p e:2p e:3p e:1p e:3p e:2p e:3`)
const strummed = (chords: string[]) =>
  each(chords, (chord, i) =>
    i % 2 === 0 ? `[${chord}] q:D! e:D e:U q:d e:D! e:U` : `[${chord}] q:D! e:D! q:U e:U e:D! e:U`,
  )
const rung = (chords: string[]) => each(chords, (chord) => `[${chord}] h.:Dr q:Ur`)

const VERSE_1 = `
  <mf> e:- e:F#4 e:F#4 e:F#4 e:E4 e:F#4 q:D4 | e:- e:D4 e:E4 e:F#4 q.:B4 e:A4 |
  h:F#4 e:- e:D4 e:E4 e:F#4 | q.:E4 e:C#4 h:- |
  e:- e:F#4 e:F#4 e:F#4 e:E4 e:F#4 q:A4 | e:- e:B4 e:A4 e:B4 q.:G4 e:E4 |
  h:F#4 e:- e:F#4 e:A4 e:F#4 | q.:E4 e:E4 h:-`
const VERSE_2 = `
  <mf> e:- e:F#4 e:F#4 e:A4 q:B4 e:A4 e:F#4 | e:- e:D4 e:G4 e:A4 q.:B4 e:D5 |
  h:A4 e:- e:F#4 e:E4 e:D4 | q.:E4 e:F#4 q:E4 q:- |
  e:- e:F#4 e:F#4 e:A4 q:B4 e:C#5 e:D5 | e:- e:B4 e:B4 e:A4 q.:G4 e:F#4 |
  h:F#4 e:- e:A4 e:B4 e:A4 | q.:C#5 e:B4 h:A4`
const PRE_TUNE = `
  q:G4 e:G4 e:F#4 q:E4 e:G4 e:A4 | h:B4 e:- e:B4 e:C#5 e:D5 |
  q:D5 e:D5 e:C#5 q:B4 e:D5 e:E5 | h.:E5~ q:-`
const HOOK = `
  <f> e:F#5! e:F#5 e:E5 e:D5 q:A4 e:D5 e:E5 | e:E5 e:F#5 e:E5 e:C#5 h:A4~ |
  e:F#5! e:F#5 e:E5 e:D5 q:B4 e:D5 e:E5 | h:D5~ e:- e:B4 e:D5 e:E5 |
  e:F#5! e:F#5 e:E5 e:D5 q:A4 e:D5 e:E5 | e:E5 e:F#5 e:A5 e:F#5 h:E5~ |
  q:D5 e:B4 e:D5 q:G5 e:F#5 e:D5 | h.:E5~ q:-`
const BRIDGE_TUNE = `
  <mp> h:B4~ h:G4 | h:A4 q:C#5 q:A4 | h:B4 q:D5 q:B4 | h.:C#5~ q:- |
  <mf> h:E5~ h:B4 | h:C#5 q:F#5 q:C#5 | <f> h:D5 h:G5 | h.:F#5~ q:-`

const VOICES: Record<string, string> = {
  D: 'D4+F#4+A4',
  A: 'C#4+E4+A4',
  Bm: 'D4+F#4+B4',
  G: 'D4+G4+B4',
  Em: 'E4+G4+B4',
  'F#m': 'C#4+F#4+A4',
  B: 'D#4+F#4+B4',
  E: 'E4+G#4+B4',
  'C#m': 'E4+G#4+C#5',
}
const pads = (chords: string[]) => keys(`<mp> ${each(chords, (chord) => `w:${VOICES[chord]}`)}`)
const pulses = (chords: string[]) =>
  keys(
    `<mf> ${each(chords, (chord) => `q:${VOICES[chord]}! q:${VOICES[chord]} e:${VOICES[chord]} q:${VOICES[chord]} e:${VOICES[chord]}`)}`,
  )

/** Root and its octave, low enough for the synth bass. */
const ROOTS: Record<string, [string, string]> = {
  D: ['D2', 'D3'],
  A: ['A1', 'A2'],
  Bm: ['B1', 'B2'],
  G: ['G1', 'G2'],
  Em: ['E1', 'E2'],
  'F#m': ['F#1', 'F#2'],
  B: ['B1', 'B2'],
  E: ['E1', 'E2'],
  'C#m': ['C#2', 'C#3'],
}
const steady = (chords: string[]) =>
  bass(
    `<mf> ${each(chords, (chord) => `q.:${ROOTS[chord][0]}! e:${ROOTS[chord][0]} e:- e:${ROOTS[chord][0]} q:${ROOTS[chord][0]}`)}`,
  )
const bouncing = (chords: string[]) =>
  bass(
    `<f> ${each(chords, (chord) => {
      const [low, high] = ROOTS[chord]
      return `e:${low}! e:${low} e:${high}. e:${low} e:${low} e:${high}. e:${low} e:${high}.`
    })}`,
  )
const heldBass = (chords: string[]) => bass(`<mp> ${each(chords, (chord) => `w:${ROOTS[chord][0]}`)}`)

const verseBeat = (more: DrumGrid = {}) =>
  drumBar({ hat: 'x.x. x.x. x.x. x.x.', clap: '.... x... .... x...', kick: 'x... ..x. x... ....', ...more })
const verseTurn = () =>
  verseBeat({ hat: 'x.x. x.x. x.x. x...', open: '.... .... .... ..x.', kick: 'x... ..x. x.x. ....' })
const build = (snare: string, dynamic: string) => drumBar({ snare, kick: 'x... x... x... x...' }, { dynamic })
const party = (crash = false) =>
  drumBar(
    {
      kick: 'x... x... x... x...',
      snare: '.... X... .... X...',
      hat: crash ? '.... x... x... x...' : 'x... x... x... x...',
      open: '..x. ..x. ..x. ..x.',
      crash: crash ? 'X... .... .... ....' : '.',
    },
    { dynamic: 'f' },
  )
const fill = () =>
  drumBar(
    {
      kick: 'x... x... x... x...',
      snare: '.... X... X.xx ....',
      hat: 'x.x. x.x. .... ....',
      tomHigh: '.... .... .... xx..',
      floor: '.... .... .... ..XX',
    },
    { dynamic: 'f' },
  )
const chorusDrums = [party(true), ...times(3, [party()]), party(true), ...times(2, [party()]), fill()]

type Part = 'electric' | 'acoustic' | 'synth' | 'piano' | 'bass' | 'drums'

const verse = (tune: string) => ({
  marker: 'Verse',
  bars: 8,
  parts: {
    electric: gtr(`<mp> ${plucked(VERSE)}`),
    synth: synth(tune),
    piano: pads(VERSE),
    bass: steady(VERSE),
    drums: times(2, [verseBeat(), verseBeat(), verseBeat(), verseTurn()]),
  },
})
const pre = {
  marker: 'Pre-chorus',
  bars: 4,
  parts: {
    electric: gtr(`<mf> ${plucked(PRE)}`),
    acoustic: gtr(`<mp> ${rung(PRE)}`),
    synth: synth(PRE_TUNE),
    piano: pads(PRE),
    bass: steady(PRE),
    drums: [
      build('x... x... x... x...', 'mp'),
      build('x... x... x... x...', 'mf'),
      build('x.x. x.x. x.x. x.x.', 'mf'),
      build('x.x. x.x. xxxx xxXX', 'f'),
    ],
  },
}
const chorus = (chords: string[], transpose = 0) => ({
  marker: transpose === 0 ? 'Chorus' : 'Chorus, one step up',
  bars: 8,
  key: 2 + transpose,
  parts: {
    electric: gtr(`<mf> ${plucked(chords)}`),
    acoustic: gtr(`<f> ${strummed(chords)}`),
    synth: synth(HOOK, transpose),
    piano: pulses(chords),
    bass: bouncing(chords),
    drums: chorusDrums,
  },
})

const TRACKS: Record<Part, PartTrack> = {
  electric: {
    name: 'Electric Guitar',
    strings: GUITAR,
    program: 27,
    color: COLORS.green,
    mix: { volume: 105, balance: 28, reverb: 26, chorus: 40 },
  },
  acoustic: {
    name: 'Acoustic Guitar',
    strings: GUITAR,
    program: 25,
    color: COLORS.orange,
    mix: { volume: 76, balance: 100, reverb: 14 },
  },
  synth: {
    name: 'Synth Lead',
    strings: GUITAR,
    program: 80,
    color: COLORS.red,
    mix: { volume: 58, balance: 63, reverb: 40, chorus: 30 },
  },
  piano: {
    name: 'Piano',
    strings: GUITAR,
    program: 0,
    color: COLORS.purple,
    mix: { volume: 54, balance: 76, reverb: 24 },
  },
  bass: {
    name: 'Synth Bass',
    strings: BASS,
    program: 38,
    color: COLORS.blue,
    mix: { volume: 62, balance: 63 },
  },
  drums: {
    name: 'Drums',
    strings: DRUM_STRINGS,
    program: 0,
    drums: true,
    color: COLORS.grey,
    mix: { volume: 64, balance: 63, reverb: 10 },
  },
}

const SECTIONS: Section<Part>[] = [
  {
    marker: 'Intro',
    bars: 4,
    bpm: 116,
    parts: {
      electric: gtr(`<mp> {palm muted} ${plucked(['D', 'A', 'Bm', 'G'])}`),
      piano: keys(`w:- | w:- | <mp> w:${VOICES.Bm} | w:${VOICES.G}`),
      drums: [
        ...times(2, [drumBar({})]),
        drumBar({ kick: 'x... x... x... x...' }, { dynamic: 'mp' }),
        drumBar({ kick: 'x... x... x... x...', clap: '.... .... .... x.xx' }),
      ],
    },
  },
  verse(VERSE_1),
  pre,
  chorus(CHORUS),
  verse(VERSE_2),
  pre,
  chorus(CHORUS),
  {
    marker: 'Bridge',
    bars: 8,
    parts: {
      acoustic: gtr(`<mp> ${rung(BRIDGE)}`),
      synth: synth(BRIDGE_TUNE),
      piano: pads(BRIDGE),
      bass: heldBass(BRIDGE),
      drums: [
        ...times(4, [
          drumBar({ stick: '.... x... .... x...', kick: 'x... .... x... ....' }, { dynamic: 'mp' }),
        ]),
        build('x... x... x... x...', 'mp'),
        build('x... x... x... x...', 'mf'),
        build('x.x. x.x. x.x. x.x.', 'mf'),
        build('xxxx xxxx xxxx XXXX', 'f'),
      ],
    },
  },
  chorus(LAST_CHORUS, 2),
  {
    marker: 'Outro',
    bars: 5,
    parts: {
      electric: gtr(`<mp> ${plucked(['E', 'B', 'C#m', 'A'])} | [E] w:Dr`),
      acoustic: gtr(`<mf> ${rung(['E', 'B', 'C#m', 'A'])} | [E] w:Dr`),
      synth: synth(
        `<mp> e:F#5 e:F#5 e:E5 e:D5 h:A4~ | w:- | e:F#5 e:F#5 e:E5 e:D5 h:B4~ | q:D5 q:B4 h:D5 | w:D5~`,
        2,
      ),
      piano: pads(['E', 'B', 'C#m', 'A', 'E']),
      bass: heldBass(['E', 'B', 'C#m', 'A', 'E']),
      drums: [
        drumBar({ crash: 'X... .... .... ....', kick: 'x... x... x... x...' }),
        ...times(3, [
          drumBar({ kick: 'x... x... x... x...', clap: '.... x... .... x...' }, { dynamic: 'mp' }),
        ]),
        drumBar({ crash: 'x... .... .... ....', kick: 'x... .... .... ....' }, { dynamic: 'mp' }),
      ],
    },
  },
]

export function buildPop(): Arrangement {
  return arrange<Part>({ title: 'Summer on Repeat', subtitle: 'Pop in D' }, { fifths: 2 }, TRACKS, SECTIONS)
}
