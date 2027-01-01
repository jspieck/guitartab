import { GUITAR } from '../songBuilder'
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
import { riffBass, riffOn } from './heavy'

/**
 * "Glass Cathedral": melodic metalcore in C minor, drop C tuning, 152 BPM, written for SereneTab.
 * A picked lead theme over big chords, chugging verses, a wide chorus, a clean bridge and a
 * breakdown.
 *
 *   Theme   | Cm | Ab | Eb | Bb |
 *   Chorus  | Ab | Eb | Bb | Cm | Ab | Eb | Bb | G |
 */

const DROP_C = [36, 43, 48, 53, 57, 62]
const BASS_DROP_C = [24, 31, 36, 41]
const SHAPES = { Cm: 'x57765', Ab: '888766', Eb: '333211', Bb: 'x35553', Fm: '555333', G: '777655' }

const riff = riffOn(DROP_C)
const bass = riffBass(BASS_DROP_C)
const lead = (text: string) => line(DROP_C, `<f> ${text}`, { position: 10 })
const clean = (text: string) => line(DROP_C, text, { shapes: SHAPES })
const pad = (text: string) => line(GUITAR, text)

/** Each melody note answered by the note below it: one picked string of sixteenths. */
const picked = (below: string, tune: string) =>
  tune
    .split(' ')
    .map((note) => `s:${note} s:${below}`)
    .join(' ')
const THEME = [
  picked('G4', 'C5 Eb5 D5 Eb5 C5 Eb5 F5 Eb5'),
  picked('Ab4', 'C5 Eb5 D5 C5 C5 Eb5 D5 C5'),
  picked('G4', 'Bb4 D5 Eb5 D5 Bb4 D5 Eb5 D5'),
  picked('F4', 'Bb4 D5 F5 D5 Bb4 D5 C5 Bb4'),
].join('|')
/** The theme a third lower, for the second time. */
const THEME_BELOW = [
  picked('Eb4', 'G4 C5 Bb4 C5 G4 C5 D5 C5'),
  picked('Eb4', 'Ab4 C5 Bb4 Ab4 Ab4 C5 Bb4 Ab4'),
  picked('Eb4', 'G4 Bb4 C5 Bb4 G4 Bb4 C5 Bb4'),
  picked('D4', 'F4 Bb4 D5 Bb4 F4 Bb4 A4 F4'),
].join('|')
const THEME_CHORDS = `
  q.:P0! e:P0 s:M0 s:M0 s:M0 s:M0 q:P0 | q.:P8! e:P8 s:M8 s:M8 s:M8 s:M8 q:P8 |
  q.:P3! e:P3 s:M3 s:M3 s:M3 s:M3 q:P3 | q.:P10! e:P10 s:M10 s:M10 s:M10 s:M10 q:P10`

const VERSE = `
  s:M0 s:M0 e:M0 s:M0 s:M0 e:P3! s:M0 s:M0 e:M0 q:P5! |
  s:M0 s:M0 e:M0 s:M0 s:M0 e:P3! e:P1! e:M0 q:P0! |
  s:M0 s:M0 e:M0 s:M0 s:M0 e:P3! s:M0 s:M0 e:M0 q:P8! |
  s:M0 s:M0 e:M0 s:M0 s:M0 e:P7! e:P5! e:P3! q:P1!`
const VERSE_LEAD = `
  w:- | w:- | w:- | h:- {tremolo picking} h:G4z | w:C5z~ | h:D5z h:Eb5z | w:C5z | h:B4z h:G4z`

const wide = (fret: number) =>
  `q.:P${fret}! e:P${fret} q:P${fret} s:M${fret} s:M${fret} s:M${fret} s:M${fret}`
const CHORUS = [8, 3, 10, 0, 8, 3, 10, 7].map(wide).join('|')
const CHORUS_TUNE = `
  q.:C5! e:Bb4 q:C5 q:Eb5 | h.:Bb4~ e:G4 e:Bb4 | q.:D5! e:C5 q:D5 q:F5 | h.:Eb5~ e:D5 e:C5 |
  q.:C5! e:Bb4 q:C5 q:Eb5 | @12 h:G5~ q:F5 q:Eb5 | q.:F5 e:D5 q:Bb4 q:D5 | h:D5~ h:B4~`

const BREAKDOWN = `
  e:M0! s:- s:M0 s:M0 s:- e:M0 q:- s:M0 s:M0 e:P1! |
  e:M0! s:- s:M0 s:M0 s:- e:M0 e:- e:M0 q:P6!~ |
  e:M0! s:- s:M0 s:M0 s:- e:M0 q:- s:M0 s:M0 e:P1! |
  s:M0 s:M0 s:M0 s:- s:M0 s:M0 s:M0 s:- h:P1!~`

const ring = (chords: string[]) =>
  chords.map((chord) => `[${chord}] e:Rr e:4r e:3r e:2r e:1r e:2r e:3r e:4r`).join('|')

const loud = { dynamic: 'f' }
const punch = (more: DrumGrid = {}) =>
  drumBar(
    { hat: 'x.x. x.x. x.x. x.x.', snare: '.... X... .... X...', kick: 'xxx. xxx. xxx. x...', ...more },
    loud,
  )
const open = (crash = false) =>
  drumBar(
    {
      ride: crash ? '.... x... x... x...' : 'x... x... x... x...',
      crash: crash ? 'X... .... .... ....' : '.',
      snare: '.... X... .... X...',
      kick: 'x..x ..x. x..x xxxx',
    },
    loud,
  )
const blast = (crash = false) =>
  drumBar(
    {
      crash: crash ? 'X... .... X... ....' : '.',
      hat: crash ? '.... .... .... ....' : 'x.x. x.x. x.x. x.x.',
      snare: '..x. ..x. ..x. ..x.',
      kick: 'xxxx xxxx xxxx xxxx',
    },
    loud,
  )
const fill = () =>
  drumBar(
    {
      snare: 'XxxX .... xx.. XX..',
      tomHigh: '.... XxxX .... ....',
      floor: '.... .... ..xx ..XX',
      kick: 'x... x... x... x...',
    },
    { dynamic: 'ff' },
  )
const drop = (kick: string, more: DrumGrid = {}) =>
  drumBar({ china: 'X... x... x... x...', snare: '.... .... X... ....', kick, ...more }, { dynamic: 'ff' })
const breakdownDrums = [
  drop('x..x x.x. .... xxx.'),
  drop('x..x x.x. ..x. x...'),
  drop('x..x x.x. .... xxx.'),
  drop('xxx. xxx. x... ....'),
]
const end = () => drumBar({ crash: 'X... .... .... ....', kick: 'x... .... .... ....' }, { dynamic: 'ff' })
const silent = drumBar({})
const themeDrums = [blast(true), blast(), blast(true), fill()]
const chorusDrums = [open(true), open(), open(), open(), open(true), open(), open(), fill()]

type Part = 'guitar1' | 'guitar2' | 'lead' | 'clean' | 'pad' | 'bass' | 'drums'

const theme = {
  marker: 'Theme',
  bars: 4,
  parts: {
    guitar1: riff(THEME_CHORDS),
    guitar2: riff(THEME_CHORDS),
    lead: lead(THEME),
    bass: bass(THEME_CHORDS),
    drums: themeDrums,
  },
}
const verse = (tune: boolean) => ({
  marker: 'Verse',
  bars: 8,
  parts: {
    guitar1: times(2, riff(VERSE)),
    guitar2: times(2, riff(VERSE)),
    ...(tune ? { lead: lead(VERSE_LEAD) } : {}),
    bass: times(2, bass(VERSE)),
    drums: [...times(7, [punch()]), fill()],
  },
})
const chorus = {
  marker: 'Chorus',
  bars: 8,
  parts: {
    guitar1: riff(CHORUS),
    guitar2: riff(CHORUS),
    lead: lead(CHORUS_TUNE),
    pad: pad('<mf> w:C4+Eb4 | w:Bb3+Eb4 | w:D4+F4 | w:C4+Eb4 | w:C4+Eb4 | w:Bb3+G4 | w:D4+F4 | w:B3+D4'),
    bass: bass(CHORUS),
    drums: chorusDrums,
  },
}

const TRACKS: Record<Part, PartTrack> = {
  guitar1: {
    name: 'Guitar 1 (Drop C)',
    strings: DROP_C,
    program: 30,
    color: COLORS.green,
    mix: { volume: 96, balance: 10, reverb: 4 },
  },
  guitar2: {
    name: 'Guitar 2 (Drop C)',
    strings: DROP_C,
    program: 30,
    color: COLORS.orange,
    mix: { volume: 96, balance: 117, reverb: 4 },
  },
  lead: {
    name: 'Lead Guitar (Drop C)',
    strings: DROP_C,
    program: 30,
    color: COLORS.red,
    mix: { volume: 112, balance: 63, reverb: 36 },
  },
  clean: {
    name: 'Clean Guitar (Drop C)',
    strings: DROP_C,
    program: 27,
    color: COLORS.purple,
    mix: { volume: 112, balance: 44, reverb: 50, chorus: 50 },
  },
  pad: {
    name: 'Strings',
    strings: GUITAR,
    program: 48,
    color: COLORS.purple,
    mix: { volume: 50, balance: 76, reverb: 50 },
  },
  bass: {
    name: 'Bass (Drop C)',
    strings: BASS_DROP_C,
    program: 34,
    color: COLORS.blue,
    mix: { volume: 94, balance: 63 },
  },
  drums: {
    name: 'Drums',
    strings: DRUM_STRINGS,
    program: 0,
    drums: true,
    color: COLORS.grey,
    mix: { volume: 56, balance: 63, reverb: 12 },
  },
}

const SECTIONS: Section<Part>[] = [
  {
    marker: 'Intro',
    bars: 4,
    bpm: 152,
    parts: {
      clean: clean(`<mp> {clean, let ring} ${ring(['Cm', 'Ab', 'Eb', 'Bb'])}`),
      pad: pad('<p> w:C4+Eb4< | w:C4+Eb4 | w:Bb3+G4 | w:Bb3+F4'),
      drums: [silent, silent, silent, drumBar({ snare: '.... .... xxxx XXXX' }, loud)],
    },
  },
  {
    ...theme,
    bars: 8,
    parts: {
      guitar1: times(2, riff(THEME_CHORDS)),
      guitar2: [...riff(THEME_CHORDS), ...line(DROP_C, `<f> {twin guitars} ${THEME_BELOW}`, { position: 7 })],
      lead: times(2, lead(THEME)),
      bass: times(2, bass(THEME_CHORDS)),
      drums: times(2, themeDrums),
    },
  },
  verse(false),
  chorus,
  theme,
  verse(true),
  chorus,
  {
    marker: 'Clean bridge',
    bars: 8,
    parts: {
      clean: clean(`<mp> ${ring(['Ab', 'Eb', 'Fm', 'Cm', 'Ab', 'Eb', 'Fm', 'G'])}`),
      lead: lead(`
        w:- | h:- {volume swell} h:G4<~ | w:Ab4<~ | h:G4~ h:Eb5~ |
        h:C5~ h:Eb5~ | h.:D5~ q:Bb4 | h:C5~ q:Ab4 q:C5 | w:B4~`),
      pad: pad(
        '<p> w:C4+Eb4< | w:Bb3+Eb4 | w:C4+F4 | w:C4+Eb4 | <mp> w:C4+Eb4 | w:Bb3+G4 | w:C4+Ab4 | w:B3+G4',
      ),
      bass: bass('w:- | w:- | w:- | w:- | w:N8 | w:N3 | w:N5 | w:N7'),
      drums: [
        ...times(4, [silent]),
        ...times(2, [
          drumBar({ kick: 'x... .... x... ....', stick: '.... x... .... x...' }, { dynamic: 'mp' }),
        ]),
        drumBar({ floor: 'x.x. x.x. x.x. x.x.', kick: 'x... x... x... x...' }),
        drumBar({ snare: 'xxxx xxxx xxxx ....', kick: 'x... x... x... ....' }, loud),
      ],
    },
  },
  {
    marker: 'Breakdown',
    bars: 8,
    parts: {
      guitar1: times(2, riff(BREAKDOWN)),
      guitar2: times(2, riff(BREAKDOWN)),
      lead: lead('w:- | w:- | w:- | w:- | w:C5z | h:Db5z h:C5z | w:C5z | h:Db5~ h:B4~'),
      bass: times(2, bass(BREAKDOWN)),
      drums: [...breakdownDrums, ...breakdownDrums.slice(0, 3), fill()],
    },
  },
  chorus,
  {
    marker: 'Outro',
    bars: 5,
    parts: {
      guitar1: riff(`${THEME_CHORDS} | w:P0!r`),
      guitar2: riff(`${THEME_CHORDS} | w:P0!r`),
      lead: lead(`${THEME} | w:C5~`),
      pad: pad('<mf> w:C4+Eb4 | w:C4+Eb4 | w:Bb3+Eb4 | w:D4+F4 | w:C4+G4'),
      bass: bass(`${THEME_CHORDS} | w:P0!`),
      drums: [blast(true), blast(), blast(true), fill(), end()],
    },
  },
]

export function buildMetalcore(): Arrangement {
  return arrange<Part>(
    { title: 'Glass Cathedral', subtitle: 'Metalcore in C minor, drop C tuning' },
    { fifths: -3, minor: true },
    TRACKS,
    SECTIONS,
  )
}
