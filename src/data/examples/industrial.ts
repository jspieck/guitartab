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
 * "Assembly Line Hymn": industrial metal in B minor, drop B tuning, 126 BPM, written for
 * SereneTab. Marching riffs on a dance beat, a sequencer that never stops, and a choir.
 *
 *   Verse   | Bm | Bm | G | F# |
 *   Chorus  | G | D | A | Bm | G | D | F# | Bm |
 */

const DROP_B = [35, 42, 47, 52, 56, 61]
const BASS_DROP_B = [23, 30, 35, 40]

const riff = riffOn(DROP_B)
const bass = riffBass(BASS_DROP_B)
const lead = (text: string, position = 12) => line(DROP_B, `<f> ${text}`, { position })
const synth = (text: string) => line(GUITAR, text)
const choir = (text: string) => line(GUITAR, text)

const MARCH = `
  e:P0! e:M0 e:M0 e:P3! e:M0 e:P5! e:P3! e:M0 | e:P0! e:M0 e:M0 e:P3! e:M0 e:P1! q:P0! |
  e:P0! e:M0 e:M0 e:P3! e:M0 e:P5! e:P3! e:M0 | e:P7! e:M0 e:P5! e:M0 e:P3! e:M0 q:P1!`
const PRE = `
  ${Array(8).fill('e:M8').join(' ')} | ${Array(8).fill('e:M10').join(' ')} |
  ${Array(8).fill('e:M5').join(' ')} | q:P7! q:P7! s:M7 s:M7 s:M7 s:M7 q:P7!`
const drive = (fret: number) =>
  `e:P${fret}! e:P${fret} e:M${fret} e:P${fret} e:M${fret} e:P${fret} e:P${fret} e:M${fret}`
const CHORUS = [8, 3, 10, 0, 8, 3, 7, 0].map(drive).join('|')
const MACHINE = `
  e:M0! s:M0 s:M0 q:- e:M0! s:M0 s:M0 q:- | e:M0! s:M0 s:M0 q:- q:P6! q:P5! |
  e:M0! s:M0 s:M0 q:- e:M0! s:M0 s:M0 q:- | s:M0 s:M0 s:M0 s:M0 q:P1! q:- q:P1!`

/** Sixteenths around one chord, the same turn on every beat. */
const turnOn = (a: string, b: string, c: string) => Array(4).fill(`s:${a}! s:${b}. s:${a}. s:${c}.`).join(' ')
const SEQUENCE = [
  turnOn('B2', 'F#3', 'D3'),
  turnOn('B2', 'F#3', 'D3'),
  turnOn('G2', 'D3', 'B2'),
  turnOn('F#2', 'C#3', 'A#2'),
].join('|')
const SEQUENCE_B = Array(4)
  .fill(turnOn('B2', 'F#3', 'D3'))
  .join('|')
const SEQUENCE_PRE = [
  turnOn('G2', 'D3', 'B2'),
  turnOn('A2', 'E3', 'C#3'),
  turnOn('E2', 'B2', 'G2'),
  turnOn('F#2', 'C#3', 'A#2'),
].join('|')
const SEQUENCE_CHORUS = [
  turnOn('G3', 'D4', 'B3'),
  turnOn('F#3', 'D4', 'A3'),
  turnOn('E3', 'C#4', 'A3'),
  turnOn('F#3', 'D4', 'B3'),
  turnOn('G3', 'D4', 'B3'),
  turnOn('F#3', 'D4', 'A3'),
  turnOn('F#3', 'C#4', 'A#3'),
  turnOn('F#3', 'D4', 'B3'),
].join('|')

const VERSE_TUNE = `
  <mf> e:B3 e:B3 e:C#4 e:D4 q:F#4 q:D4 | q:E4 e:D4 e:C#4 h:B3~ |
  e:D4 e:D4 e:E4 e:F#4 q:G4 q:D4 | q:E4 e:D4 e:C#4 h:C#4~ |
  e:B3 e:B3 e:C#4 e:D4 q:F#4 q:D4 | q:E4 e:F#4 e:E4 h:D4~ |
  e:D4 e:D4 e:E4 e:F#4 q:G4 q:B4 | q:A#4 e:F#4 e:C#4 h:F#4~`
const CHORUS_TUNE = `
  q.:B4! e:A4 h:B4~ | q.:A4 e:F#4 h:D4~ | q.:E4! e:F#4 q:A4 q:C#5 | w:B4~ |
  q.:B4! e:C#5 h:D5~ | q.:F#5 e:E5 h:D5~ | q.:C#5! e:D5 q:E5 q:C#5 | w:B4~`
const SOLO = `
  {solo} q.:F#5~ e:E5 q:D5 q:B4 | e:C#5 e:D5h e:C#5 e:B4 h:F#4~ |
  q.:G4/ e:B4 q:D5 e:E5h e:D5 | h:C#5~ h:A#4~ |
  {tremolo picking} q:B4z q:C#5z q:D5z q:F#5z | h:E5z h:D5z |
  e:D5 e:B4 e:G4 e:B4 e:D5 e:B4 e:D5 e:E5 | q:F#5^~ e:F#5 e:E5 h:C#5~`
const PAD_CHORUS = `
  <mf> w:B3+D4+G4 | w:A3+D4+F#4 | w:A3+C#4+E4 | w:B3+D4+F#4 |
  w:B3+D4+G4 | w:A3+D4+F#4 | w:A#3+C#4+F#4 | w:B3+D4+F#4`

const loud = { dynamic: 'f' }
const machine = (more: DrumGrid = {}) =>
  drumBar(
    { kick: 'x... x... x... x...', snare: '.... X... .... X...', hat: '..x. ..x. ..x. ..x.', ...more },
    loud,
  )
const pulse = () =>
  drumBar({ kick: 'x... x... x... x...', clap: '.... x... .... x...', hat: 'x.xx x.xx x.xx x.xx' })
const big = (crash = false) =>
  machine({
    hat: '.',
    open: crash ? '..x. ..x. ..x. ..x.' : 'x.x. x.x. x.x. x.x.',
    crash: crash ? 'X... .... .... ....' : '.',
    kick: 'x... x.x. x... x.x.',
  })
const fill = () =>
  drumBar(
    {
      kick: 'x... x... x... x...',
      snare: 'x.xx x.xx .... XXXX',
      floor: '.... .... xxxx ....',
    },
    { dynamic: 'ff' },
  )
const hammer = (kick: string, more: DrumGrid = {}) =>
  drumBar({ kick, china: '.... X... .... X...', snare: '.... X... .... X...', ...more }, { dynamic: 'ff' })
const marchDrums = [machine({ crash: 'X... .... .... ....' }), machine(), machine(), fill()]
const chorusDrums = [big(true), big(), big(), big(), big(true), big(), big(), fill()]
const pulses = [...times(3, [pulse()]), machine({ snare: '.... X... .... X.XX' })]

type Part = 'guitar1' | 'guitar2' | 'lead' | 'sequencer' | 'choir' | 'bass' | 'drums'

const march = (bars: number) => ({
  marker: 'March',
  bars,
  parts: {
    guitar1: times(bars / 4, riff(MARCH)),
    guitar2: times(bars / 4, riff(MARCH)),
    sequencer: times(bars / 4, synth(`<mf> ${SEQUENCE_B}`)),
    bass: times(bars / 4, bass(MARCH)),
    drums: times(bars / 4, marchDrums),
  },
})
const verse = {
  marker: 'Verse',
  bars: 8,
  parts: {
    lead: lead(VERSE_TUNE, 5),
    sequencer: times(2, synth(`<mf> ${SEQUENCE}`)),
    bass: times(
      2,
      bass(
        'e:N0 e:N0 e:N0 e:N0 e:N0 e:N0 e:N0 e:N0 | % | e:N8 e:N8 e:N8 e:N8 e:N8 e:N8 e:N8 e:N8 | e:N7 e:N7 e:N7 e:N7 e:N7 e:N7 e:N7 e:N7',
      ),
    ),
    drums: times(2, pulses),
  },
}
const pre = {
  marker: 'Pre-chorus',
  bars: 4,
  parts: {
    guitar1: riff(PRE),
    guitar2: riff(PRE),
    sequencer: synth(`<mf> ${SEQUENCE_PRE}`),
    choir: choir('<mp> w:B3+D4< | w:C#4+E4 | w:B3+E4 | <f> w:C#4+F#4'),
    bass: bass(PRE),
    drums: [pulse(), pulse(), machine(), fill()],
  },
}
const chorus = {
  marker: 'Chorus',
  bars: 8,
  parts: {
    guitar1: riff(CHORUS),
    guitar2: riff(CHORUS),
    lead: lead(CHORUS_TUNE),
    sequencer: synth(`<mp> ${SEQUENCE_CHORUS}`),
    choir: choir(PAD_CHORUS),
    bass: bass(CHORUS),
    drums: chorusDrums,
  },
}

const TRACKS: Record<Part, PartTrack> = {
  guitar1: {
    name: 'Guitar 1 (Drop B)',
    strings: DROP_B,
    program: 30,
    color: COLORS.green,
    mix: { volume: 96, balance: 10, reverb: 2 },
  },
  guitar2: {
    name: 'Guitar 2 (Drop B)',
    strings: DROP_B,
    program: 30,
    color: COLORS.orange,
    mix: { volume: 96, balance: 117, reverb: 2 },
  },
  lead: {
    name: 'Lead Guitar (Drop B)',
    strings: DROP_B,
    program: 30,
    color: COLORS.red,
    mix: { volume: 110, balance: 63, reverb: 30 },
  },
  sequencer: {
    name: 'Sequencer',
    strings: GUITAR,
    program: 81,
    color: COLORS.purple,
    mix: { volume: 62, balance: 80, reverb: 16 },
  },
  choir: {
    name: 'Choir',
    strings: GUITAR,
    program: 52,
    color: COLORS.purple,
    mix: { volume: 72, balance: 50, reverb: 60 },
  },
  bass: {
    name: 'Synth Bass (Drop B)',
    strings: BASS_DROP_B,
    program: 38,
    color: COLORS.blue,
    mix: { volume: 74, balance: 63 },
  },
  drums: {
    name: 'Drums',
    strings: DRUM_STRINGS,
    program: 0,
    drums: true,
    color: COLORS.grey,
    mix: { volume: 58, balance: 63, reverb: 10 },
  },
}

const SECTIONS: Section<Part>[] = [
  {
    marker: 'Intro',
    bars: 4,
    bpm: 126,
    parts: {
      sequencer: synth(`<mp> ${SEQUENCE_B}`),
      choir: choir('w:- | w:- | <p> w:B3+F#4< | <mp> w:C#4+F#4'),
      drums: [
        drumBar({}),
        drumBar({}),
        drumBar({ kick: 'x... x... x... x...' }),
        drumBar({ kick: 'x... x... x... ....', snare: '.... .... .... XXXX' }, loud),
      ],
    },
  },
  march(8),
  verse,
  march(4),
  pre,
  chorus,
  march(4),
  {
    marker: 'The machine',
    bars: 8,
    parts: {
      guitar1: times(2, riff(MACHINE)),
      guitar2: times(2, riff(MACHINE)),
      sequencer: synth(`w:- | w:- | w:- | w:- | <mf> ${SEQUENCE_B}`),
      choir: choir('w:- | w:- | w:- | w:- | <mf> w:B3+F#4 | w:B3+G4 | w:B3+F#4 | w:C4+G4'),
      bass: times(2, bass(MACHINE)),
      drums: [
        ...times(2, [
          hammer('x.xx .... x.xx ....'),
          hammer('x.xx .... x... x...'),
          hammer('x.xx .... x.xx ....'),
        ]).slice(0, 3),
        hammer('xxxx x... .... x...'),
        hammer('x.xx .... x.xx ....'),
        hammer('x.xx .... x... x...'),
        hammer('x.xx .... x.xx ....'),
        fill(),
      ],
    },
  },
  {
    marker: 'Solo',
    bars: 8,
    parts: {
      guitar1: times(2, riff([0, 0, 8, 7].map(drive).join('|'))),
      guitar2: times(2, riff([0, 0, 8, 7].map(drive).join('|'))),
      lead: lead(SOLO),
      sequencer: times(2, synth(`<mp> ${SEQUENCE}`)),
      bass: times(2, bass([0, 0, 8, 7].map(drive).join('|'))),
      drums: [...times(7, [machine()]), fill()],
    },
  },
  pre,
  chorus,
  {
    marker: 'Outro',
    bars: 5,
    parts: {
      guitar1: riff(`${MARCH} | w:P0!r`),
      guitar2: riff(`${MARCH} | w:P0!r`),
      lead: lead('q.:F#5~ e:E5 q:D5 q:B4 | h:C#5~ h:B4~ | q.:F#5~ e:E5 q:D5 q:F#5 | h:E5~ h:D5~ | w:B4~'),
      sequencer: synth(`<mf> ${SEQUENCE_B} | w:B2`),
      choir: choir('<mf> w:B3+F#4 | w:B3+F#4 | w:B3+F#4 | w:B3+F#4 | w:B3+D4+F#4'),
      bass: bass(`${MARCH} | w:P0!`),
      drums: [
        ...marchDrums,
        drumBar({ crash: 'X... .... .... ....', kick: 'x... .... .... ....' }, { dynamic: 'ff' }),
      ],
    },
  },
]

export function buildIndustrial(): Arrangement {
  return arrange<Part>(
    { title: 'Assembly Line Hymn', subtitle: 'Industrial metal in B minor, drop B tuning' },
    { fifths: 2, minor: true },
    TRACKS,
    SECTIONS,
  )
}
