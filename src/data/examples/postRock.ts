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
import { drumPart, each, lastHit, part, silent } from './parts'

/**
 * "Satellites Over Home": instrumental post-rock in D, 108 BPM, written for SereneTab. One
 * eight-bar circle that grows: a figure on a clean guitar, bass, a slow tune, drums, silence,
 * and then everything at once.
 *
 *   | D | D | Bm | Bm | G | G | D | A |
 */

const SHAPES = { D: 'x57775', Bm: 'x24432', G: '355433', A: '577655' }
const CHORDS = ['D', 'D', 'Bm', 'Bm', 'G', 'G', 'D', 'A']

const figure = (text: string) => line(GUITAR, text, { position: 12 })
const second = (text: string) => line(GUITAR, text, { position: 5 })
const high = (text: string) => line(GUITAR, text, { position: 10 })
const wall = (text: string) => line(GUITAR, text, { shapes: SHAPES })
const keys = (text: string) => line(GUITAR, text)
const bass = (text: string) => line(BASS, text)

/** Three strings ringing into each other; the lowest follows the chord, the highest wanders. */
const ring = (low: string, middle: string, first: string, second: string, last = middle) =>
  [low, middle, first, middle, low, middle, second, last].map((note) => `e:${note}r`).join(' ')
const TURNING = ring('A4/3', 'D5/2', 'F#5', 'E5')
const FIGURE = [
  TURNING,
  ring('A4/3', 'D5/2', 'F#5', 'A5'),
  ring('F#4/4', 'D5/2', 'F#5', 'E5'),
  ring('F#4/4', 'D5/2', 'F#5', 'A5', 'F#5'),
  ring('G4/3', 'D5/2', 'F#5', 'G5'),
  ring('G4/3', 'D5/2', 'G5', 'A5', 'G5'),
  TURNING,
  ring('A4/3', 'C#5/2', 'E5', 'F#5', 'E5'),
].join('|')
const TUNE = `
  h.:D4~ q:E4 | h:F#4 h:A4~ | h.:B4~ q:A4 | h:F#4 h:D4~ | h.:D4~ q:F#4 | h:G4 h:B4~ | h.:A4~ q:F#4 | w:E4~`
/** An octave up, tremolo-picked, and the last line climbs instead of falling. */
const TUNE_HIGH = `
  @14 h.:D5z q:E5z | h:F#5z h:A5z | h.:F#5z q:E5z | h:D5z h:B4z | h.:D5z q:F#5z | h:G5z h:D5z | h.:F#5z q:A5z | h:E5z h:C#5z`
const TUNE_TOP = `
  @14 h.:D5z q:E5z | h:F#5z h:A5z | h.:B5z q:A5z | h:F#5z h:D5z | h.:D5z q:F#5z | h:G5z h:B5z | h.:A5z q:F#5z | h:E5z h:A5z`
const BELLS = `
  q:- q:F#5 h:- | q:- q:A5 h:- | q:- q:F#5 h:- | q:- q:D5 h:- | q:- q:B5 h:- | q:- q:G5 h:- | q:- q:A5 h:- | q:- q:E5 q:C#5 q:-`
const PIANO = `
  w:D4+F#4+A4r | h:- h:E4r | w:B3+D4+F#4r | h:- h:A4r | w:B3+D4+G4r | h:- h:F#4r | w:A3+D4+F#4r | w:A3+C#4+E4r`

const ROOTS: Record<string, string> = { D: 'D2', Bm: 'B1', G: 'G1', A: 'A1' }
const held = each(CHORDS, (chord) => `w:${ROOTS[chord]}`)
const walking = each(CHORDS, (chord) => `q.:${ROOTS[chord]} e:${ROOTS[chord]} h:${ROOTS[chord]}`)
const driving = each(CHORDS, (chord) => Array(8).fill(`e:${ROOTS[chord]}`).join(' '))
const strummed = each(CHORDS, (chord) => `[${chord}] ${Array(4).fill('s:D! s:U s:D s:U').join(' ')}`)
const PAD = '<p> w:F#3+A3 | w:= | w:F#3+B3 | w:= | w:G3+B3 | w:= | w:F#3+A3 | w:E3+A3'

const quiet = (more: DrumGrid = {}) =>
  drumBar(
    { ride: 'x... x... x... x...', stick: '.... .... x... ....', kick: 'x... ..x. .... ....', ...more },
    { dynamic: 'p' },
  )
const growing = (more: DrumGrid = {}) =>
  drumBar(
    { ride: 'x.x. x.x. x.x. x.x.', snare: '.... .... X... ...o', kick: 'x... ..x. ..x. ....', ...more },
    { dynamic: 'mf' },
  )
const all = (crash: boolean) =>
  drumBar(
    {
      crash: crash ? 'X... .... X... ....' : 'x... .... x... ....',
      open: '..x. x.x. ..x. x.x.',
      snare: '.... X... .... X...',
      kick: 'x..x ..x. x..x ..x.',
    },
    { dynamic: 'f' },
  )
const roll = (dynamic: string, snare = 'xxxx xxxx xxxx xxxx') =>
  drumBar({ snare, kick: 'x... x... x... x...' }, { dynamic })
const fill = () =>
  drumBar(
    {
      snare: 'XxXx .... XxXx ....',
      tomHigh: '.... XxXx .... ....',
      floor: '.... .... .... XxXx',
      kick: 'x... x... x... x...',
    },
    { dynamic: 'ff' },
  )
const climax = [all(true), all(false), all(true), all(false), all(true), all(false), all(true), fill()]

type Part = 'figure' | 'second' | 'wall' | 'piano' | 'bells' | 'strings' | 'bass' | 'drums'

const TRACKS: Record<Part, PartTrack> = {
  figure: part('Clean Guitar', GUITAR, 27, 'green', [112, 34, 70]),
  second: part('Lead Guitar', GUITAR, 29, 'red', [112, 76, 60]),
  wall: part('Distorted Guitar', GUITAR, 30, 'orange', [88, 96, 30]),
  piano: part('Piano', GUITAR, 0, 'purple', [84, 50, 50]),
  bells: part('Celesta', GUITAR, 8, 'purple', [86, 88, 60]),
  strings: part('Strings', GUITAR, 48, 'purple', [56, 63, 60]),
  bass: part('Bass', BASS, 33, 'blue', [94, 62, 6]),
  drums: drumPart(62, 30),
}

const SECTIONS: Section<Part>[] = [
  { marker: 'Signal', bars: 8, bpm: 108, parts: { figure: figure(`<p> ${FIGURE}`) } },
  {
    marker: 'Orbit',
    bars: 8,
    parts: {
      figure: figure(`<mp> ${FIGURE}`),
      strings: keys(PAD),
      bass: bass(`<mp> ${held}`),
      drums: [...silent(4), ...times(4, [quiet()])],
    },
  },
  {
    marker: 'The tune',
    bars: 8,
    parts: {
      figure: figure(`<mp> ${FIGURE}`),
      second: second(`<mf> ${TUNE}`),
      strings: keys(PAD),
      bass: bass(`<mf> ${walking}`),
      drums: [...times(7, [quiet()]), drumBar({ snare: '.... .... ..xx xxxx', kick: 'x... .... x... ....' })],
    },
  },
  {
    marker: 'The tune, wider',
    bars: 8,
    parts: {
      figure: figure(`<mf> ${FIGURE}`),
      second: second(`<f> ${TUNE}`),
      bells: keys(`<mp> ${BELLS}`),
      strings: keys(PAD),
      bass: bass(`<f> ${walking}`),
      drums: [...times(7, [growing()]), fill()],
    },
  },
  {
    marker: 'Radio silence',
    bars: 8,
    parts: { piano: keys(`<mp> ${PIANO}`), bells: keys(`<p> ${BELLS}`) },
  },
  {
    marker: 'Countdown',
    bars: 8,
    parts: {
      figure: figure(`<mf> ${FIGURE}`),
      piano: keys(`<mp> ${PIANO}`),
      bass: bass(`<mf> ${driving}`),
      strings: keys(PAD.replace('<p>', '<mf>')),
      drums: [
        roll('pp'),
        roll('pp'),
        roll('p'),
        roll('p'),
        roll('mp'),
        roll('mp'),
        roll('mf'),
        roll('f', 'xxxx xxxx XXXX XXXX'),
      ],
    },
  },
  {
    marker: 'Everything',
    bars: 16,
    parts: {
      figure: times(2, figure(`<f> ${FIGURE}`)),
      second: high(`<f> {tremolo picking} ${TUNE_HIGH} | ${TUNE_TOP}`),
      wall: times(2, wall(`<f> ${strummed}`)),
      strings: times(2, keys(PAD.replace('<p>', '<f>'))),
      bass: times(2, bass(`<f> ${driving}`)),
      drums: times(2, climax),
    },
  },
  {
    marker: 'Signal lost',
    bars: 5,
    parts: {
      figure: figure(
        `<mp> ${Array(3).fill(TURNING).join('|')} | <p> e:A4/3r e:D5/2r e:E5r e:F#5r h:- | w:A4/3+D5/2+F#5/1r`,
      ),
      wall: wall('<f> [D] w:D!r | w:- | w:- | w:- | w:-'),
      bass: bass('<f> w:D2 | w:- | w:- | w:- | <p> w:D2'),
      drums: [lastHit(), ...silent(4)],
    },
  },
]

export function buildPostRock(): Arrangement {
  return arrange<Part>(
    { title: 'Satellites Over Home', subtitle: 'Instrumental post-rock in D' },
    { fifths: 2 },
    TRACKS,
    SECTIONS,
  )
}
