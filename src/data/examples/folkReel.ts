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
 * "The Fox's Errand": a reel in E minor (dorian), 200 BPM, written for SereneTab. Three parts of
 * eight bars, handed around between tenor banjo, fiddle and whistle, faster at the end.
 *
 *   A  | Em | Em | D | D | Em | G | C D | Em |
 *   B  | Em | D | Em | Bm | C | G | C D | Em |
 *   C  | G | C | G | D | G | C | D | G |
 */

const VIOLIN = [55, 62, 69, 76]
/** The Irish tenor banjo: a fiddle's strings, an octave lower. */
const TENOR_BANJO = [43, 50, 57, 64]
const SHAPES = { Em: '022000', D: 'xx0232', G: '320003', C: 'x32010', Bm: 'x24432', Am: 'x02210' }
const CHORDS_A = ['Em', 'Em', 'D', 'D', 'Em', 'G', 'C D', 'Em']
const CHORDS_B = ['Em', 'D', 'Em', 'Bm', 'C', 'G', 'C D', 'Em']
const CHORDS_C = ['G', 'C', 'G', 'D', 'G', 'C', 'D', 'G']

const TUNE_A = `
  q:E4 e:G4 e:A4 q:B4 e:A4 e:B4 | e:D5 e:B4 e:A4 e:B4 e:G4 e:A4 e:G4 e:E4 |
  q:D4 e:A4 e:D4 e:B4 e:D4 e:A4 e:F#4 | e:A4 e:F#4 e:D5 e:B4 e:A4 e:F#4 e:E4 e:D4 |
  q:E4 e:G4 e:A4 q:B4 e:A4 e:B4 | e:D5 e:B4 e:G4 e:B4 q:D5 e:E5 e:D5 |
  e:C5 e:E5 e:D5 e:C5 e:B4 e:A4 e:F#4 e:A4 | q:G4 e:F#4 e:D4 h:E4`
const TUNE_B = `
  q:E5 e:G5 e:F#5 q:E5 e:D5 e:B4 | e:A4 e:B4 e:D5 e:E5 e:F#5 e:D5 e:A4 e:D5 |
  q:E5 e:G5 e:F#5 e:E5 e:D5 e:B4 e:D5 | q:F#5 e:E5 e:D5 q:B4 q:D5 |
  q:E5 e:G5 e:E5 e:C5 e:E5 e:G5 e:E5 | e:D5 e:B4 e:G4 e:B4 q:D5 e:B4 e:D5 |
  e:C5 e:E5 e:D5 e:C5 e:B4 e:A4 e:F#4 e:A4 | q:G4 e:F#4 e:D4 h:E4`
const TUNE_C = `
  q:B4 e:D5 e:B4 q:G4 e:B4 e:D5 | q:E5 e:G5 e:E5 q:C5 e:E5 e:G5 |
  q:D5 e:B4 e:D5 e:G5 e:D5 e:B4 e:G4 | q:A4 e:F#4 e:A4 e:D5 e:A4 e:F#4 e:D4 |
  q:B4 e:D5 e:B4 q:G4 e:B4 e:D5 | q:E5 e:G5 e:E5 q:C5 e:E5 e:G5 |
  e:F#5 e:E5 e:D5 e:C5 e:B4 e:A4 e:F#4 e:A4 | q:G4 e:B4 e:D5 h:G5`
/** The first part at half speed, as an air. */
const AIR = `
  h:E4 q.:G4 e:A4 | h.:B4~ q:A4 | h:F#4/ q:A4 q:F#4 | h.:D4~ q:- |
  h:E4 q.:G4 e:A4 | h:B4 h:D5~ | q:E5 q:D5 q:B4 q:A4 | h.:B4~ q:-`
/** Long notes under the tunes. */
const DRONE = '<p> w:E4 | w:= | w:D4 | w:F#4 | w:E4 | w:D4 | h:E4 h:F#4 | w:E4'
const DRONE_B = '<mp> w:B4 | w:A4 | w:B4 | w:F#4 | w:G4 | w:G4 | h:G4 h:F#4 | w:E4'

const gtr = (text: string) => line(GUITAR, text, { shapes: SHAPES })
const banjo = (text: string) => line(TENOR_BANJO, text, { position: 12, transpose: -12 })
const fiddle = (text: string) => line(VIOLIN, text, { position: 0 })
const whistle = (text: string) => line(GUITAR, text)
const bass = (text: string) => line(BASS, text, { position: 0 })

const strum = (chords: string[]) =>
  chords
    .map((bar, i) => {
      const [first, second] = bar.split(' ')
      if (second) return `[${first}] q:R! e:D e:U [${second}] q:R! e:D e:U`
      const name = i > 0 && chords[i - 1] === first ? '' : `[${first}]`
      return `${name} q:R! e:D e:U ${i % 2 === 0 ? 'q:d! e:D e:U' : 'e:d! e:U e:D e:U'}`
    })
    .join('|')
const plucked = (chords: string[]) =>
  chords.map((chord) => `[${chord}] e:Rr e:4r e:3r e:2r e:1r e:2r e:3r e:2r`).join('|')

const BASS_LINE: Record<string, string> = {
  Em: 'h:E1 h:B1',
  D: 'h:D2 h:A1',
  G: 'h:G1 h:D2',
  C: 'h:C2 h:G1',
  Bm: 'h:B1 h:F#1',
  Am: 'h:A1 h:E1',
  'C D': 'h:C2 h:D2',
}
const low = (chords: string[]) => bass(`<mf> ${chords.map((chord) => BASS_LINE[chord]).join('|')}`)

/** A frame drum: low strokes on the beat, light ones between. */
const frame = (more: DrumGrid = {}, dynamic = 'mp') =>
  drumBar({ floor: 'X.o. ..x. X.o. ..x.', tomLow: '.... x... .... x...', ...more }, { dynamic })
const roll = () => frame({ floor: 'X.o. x.o. Xxx. ....', tomLow: '.... .... .... X.x.' }, 'mf')
const beatOf = (dynamic = 'mp') => [...times(3, [frame({}, dynamic)]), roll()]
const stomp = () =>
  frame({ tomLow: '.', kick: 'X... .... X... ....', tambourine: '.... X... .... X...' }, 'mf')
const stomps = [...times(7, [stomp()]), roll()]

type Part = 'guitar' | 'banjo' | 'fiddle' | 'whistle' | 'bass' | 'percussion'

const TRACKS: Record<Part, PartTrack> = {
  guitar: {
    name: 'Acoustic Guitar',
    strings: GUITAR,
    program: 25,
    color: COLORS.green,
    mix: { volume: 74, balance: 40, reverb: 14 },
  },
  banjo: {
    name: 'Tenor Banjo',
    strings: TENOR_BANJO,
    program: 105,
    color: COLORS.orange,
    mix: { volume: 112, balance: 78, reverb: 16 },
  },
  fiddle: {
    name: 'Fiddle',
    strings: VIOLIN,
    program: 110,
    color: COLORS.red,
    mix: { volume: 104, balance: 94, reverb: 30 },
  },
  whistle: {
    name: 'Tin Whistle',
    strings: GUITAR,
    program: 74,
    color: COLORS.purple,
    mix: { volume: 62, balance: 52, reverb: 36 },
  },
  bass: {
    name: 'Upright Bass',
    strings: BASS,
    program: 32,
    color: COLORS.blue,
    mix: { volume: 90, balance: 62, reverb: 8 },
  },
  percussion: {
    name: 'Frame Drum',
    strings: DRUM_STRINGS,
    program: 0,
    drums: true,
    color: COLORS.grey,
    mix: { volume: 62, balance: 63, reverb: 20 },
  },
}

const SECTIONS: Section<Part>[] = [
  {
    marker: 'Intro',
    bars: 4,
    bpm: 200,
    parts: {
      guitar: gtr(`<mp> ${strum(['Em', 'Em', 'D', 'Em'])}`),
      percussion: [...times(2, [drumBar({})]), frame(), roll()],
    },
  },
  {
    marker: 'Part A: banjo',
    bars: 8,
    repeat: true,
    parts: {
      guitar: gtr(`<mp> ${strum(CHORDS_A)}`),
      banjo: banjo(`<f> ${TUNE_A}`),
      percussion: times(2, beatOf()),
    },
  },
  {
    marker: 'Part B: banjo',
    bars: 8,
    repeat: true,
    parts: {
      guitar: gtr(`<mp> ${strum(CHORDS_B)}`),
      banjo: banjo(`<f> ${TUNE_B}`),
      fiddle: fiddle(DRONE_B),
      bass: low(CHORDS_B),
      percussion: times(2, beatOf()),
    },
  },
  {
    marker: 'Part A: fiddle',
    bars: 8,
    parts: {
      guitar: gtr(`<mf> ${strum(CHORDS_A)}`),
      fiddle: fiddle(`<f> ${TUNE_A}`),
      whistle: whistle(DRONE),
      bass: low(CHORDS_A),
      percussion: times(2, beatOf('mf')),
    },
  },
  {
    marker: 'Part B: fiddle',
    bars: 8,
    parts: {
      guitar: gtr(`<mf> ${strum(CHORDS_B)}`),
      banjo: banjo(`<mf> ${TUNE_B}`),
      fiddle: fiddle(`<f> ${TUNE_B}`),
      bass: low(CHORDS_B),
      percussion: times(2, beatOf('mf')),
    },
  },
  {
    marker: 'Part C: together',
    bars: 8,
    repeat: true,
    parts: {
      guitar: gtr(`<f> ${strum(CHORDS_C)}`),
      banjo: banjo(`<f> ${TUNE_C}`),
      fiddle: fiddle(`<mf> ${TUNE_C}`),
      whistle: whistle(`<mf> ${TUNE_C}`),
      bass: low(CHORDS_C),
      percussion: stomps,
    },
  },
  {
    marker: 'The air',
    bars: 8,
    parts: {
      guitar: gtr(`<p> {let it ring} ${plucked(['Em', 'G', 'D', 'D', 'Em', 'G', 'Am', 'Em'])}`),
      whistle: whistle(`<mf> ${AIR}`),
      fiddle: fiddle('<p> w:- | w:- | w:- | w:- | w:B3< | w:D4 | w:E4 | w:E4'),
      percussion: [...times(6, [drumBar({})]), frame({}, 'p'), roll()],
    },
  },
  {
    marker: 'Part A: faster',
    bars: 8,
    bpm: 212,
    parts: {
      guitar: gtr(`<f> ${strum(CHORDS_A)}`),
      banjo: banjo(`<f> ${TUNE_A}`),
      fiddle: fiddle(`<f> ${TUNE_A}`),
      bass: low(CHORDS_A),
      percussion: stomps,
    },
  },
  {
    marker: 'Part B: faster',
    bars: 8,
    parts: {
      guitar: gtr(`<f> ${strum(CHORDS_B)}`),
      banjo: banjo(`<f> ${TUNE_B}`),
      fiddle: fiddle(`<f> ${TUNE_B}`),
      whistle: whistle(`<mf> ${TUNE_B}`),
      bass: low(CHORDS_B),
      percussion: stomps,
    },
  },
  {
    marker: 'Ending',
    bars: 3,
    parts: {
      guitar: gtr('<f> [C] q:D! q:- [D] q:D! q:- | [Em] q:D! q:- h:- | [Em] w:Dr'),
      banjo: banjo('<f> e:C5 e:E5 e:D5 e:C5 e:B4 e:A4 e:F#4 e:A4 | q:G4 e:F#4 e:D4 h:E4 | w:E4'),
      fiddle: fiddle('<f> e:C5 e:E5 e:D5 e:C5 e:B4 e:A4 e:F#4 e:A4 | q:G4 e:F#4 e:D4 h:E4 | w:E4+B4'),
      whistle: whistle('<mf> e:C5 e:E5 e:D5 e:C5 e:B4 e:A4 e:F#4 e:A4 | q:G4 e:F#4 e:D4 h:E4 | w:E5~'),
      bass: bass('<f> q:C2 q:- q:D2 q:- | q:E1 q:- h:- | w:E1'),
      percussion: [
        drumBar({ kick: 'X... .... X... ....' }),
        drumBar({ kick: 'X... .... .... ....', floor: '.... .... xxxx xxxx' }),
        drumBar({ kick: 'X... .... .... ....', floor: 'X... .... .... ....' }),
      ],
    },
  },
]

export function buildFolkReel(): Arrangement {
  return arrange<Part>(
    { title: 'The Fox’s Errand', subtitle: 'Reel in E minor' },
    { fifths: 2, minor: true },
    TRACKS,
    SECTIONS,
  )
}
