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
 * "Thirteen Breakers": a surf instrumental in E minor, 168 BPM, written for SereneTab. Wet clean
 * guitar with tremolo picking over a falling bass line, tom-toms, an organ solo.
 *
 *   A  | Em | D | C | B7 | Em | D | C | B7 |      B  | G | D | Am | B7 | G | D | C B7 | Em |
 */

const SHAPES = { Em: '022000', D: 'xx0232', C: 'x32010', B7: 'x21202', G: '320003', Am: 'x02210' }
const A = ['Em', 'D', 'C', 'B7', 'Em', 'D', 'C', 'B7']
const B = ['G', 'D', 'Am', 'B7', 'G', 'D', 'C B7', 'Em']

const gtr = (text: string) => line(GUITAR, text, { shapes: SHAPES })
const lead = (text: string) => line(GUITAR, text)
const organ = (text: string) => line(GUITAR, text)
const bass = (text: string) => line(BASS, text)

const chop = (chords: string[]) =>
  each(chords, (bar) => {
    const [first, second] = bar.split(' ')
    return `[${first}] q:R e:U! e:U ${second ? `[${second}] ` : ''}q:R e:U! e:U`
  })
const run = (chords: string[]) =>
  each(chords, (bar) => {
    const [first, second = first] = bar.split(' ')
    const [one, two] = [bassNotes(first), bassNotes(second)]
    return `e:${one.root}! e:${one.root} e:${one.root} e:${one.fifth} e:${two.root}! e:${two.root} e:${two.fifth} e:${two.root}`
  })

/** Tremolo picking on the held notes. */
const TUNE_A = `
  h.:E4z e:F#4 e:G4 | h.:F#4z e:E4 e:D4 | h.:E4z e:D4 e:C4 | w:B3z |
  h.:G4z e:A4 e:B4 | h.:A4z e:G4 e:F#4 | q:G4z q:F#4z q:E4z q:C5z | h:B4z h:D#4z`
const TUNE_A_HIGH = `
  h.:E5z e:F#5 e:G5 | h.:F#5z e:E5 e:D5 | h.:E5z e:D5 e:C5 | w:B4z |
  h.:G5z e:A5 e:B5 | h.:A5z e:G5 e:F#5 | q:G5z q:F#5z q:E5z q:C5z | h:B4z h:D#5z`
const TUNE_B = `
  q:B4 q:D5 q.:B4~ e:A4 | h:A4 h:F#4~ | q:C5 q:E5 q.:C5~ e:B4 | h.:B4~ q:D#5 |
  q:G5 q:F#5 q:E5 q:D5 | q:F#5 q:E5 h:D5~ | q:E5 q:C5 q:D#5 q:B4 | w:E5~`
const ORGAN_SOLO = `
  <f> {organ} q:E5 e:E5 e:G5 q:E5 q:B4 | q:D5 e:D5 e:F#5 q:D5 q:A4 | q:C5 e:C5 e:E5 q:C5 q:G4 | e:B4 e:C5 e:B4 e:A4 h:F#4 |
  e:E5 e:G5 e:B5 e:G5 e:E5 e:G5 q:B5 | e:D5 e:F#5 e:A5 e:F#5 e:D5 e:F#5 q:A5 | q:G5 q:E5 q:C5 q:E5 | h:D#5 h:F#5`
const VOICES: Record<string, string> = {
  Em: 'G3+B3+E4',
  D: 'F#3+A3+D4',
  C: 'G3+C4+E4',
  B7: 'F#3+A3+D#4',
  G: 'G3+B3+D4',
  Am: 'A3+C4+E4',
}
const held = (chords: string[]) =>
  each(chords, (bar) => {
    const [first, second] = bar.split(' ')
    return second ? `h:${VOICES[first]} h:${VOICES[second]}` : `w:${VOICES[first]}`
  })

const loud = { dynamic: 'f' }
const surf = (more: DrumGrid = {}) =>
  drumBar(
    { ride: 'x.x. x.x. x.x. x.x.', snare: '.... X.x. .... X...', kick: 'x... .... x.x. ....', ...more },
    loud,
  )
const turn = () =>
  surf({
    ride: 'x.x. x.x. .... ....',
    snare: '.... X.x. xxxx ....',
    floor: '.... .... .... XxXx',
    kick: 'x... .... x... x...',
  })
const toms = (tail = 'X...') =>
  drumBar(
    { floor: `X.x. xxx. X.x. ${tail}`, kick: 'x... x... x... x...', tomHigh: '.... ...x .... ....' },
    loud,
  )
const eight = [...times(3, [surf()]), turn(), ...times(3, [surf()]), turn()]
const crashIn = [surf({ crash: 'X... .... .... ....', ride: '..x. x.x. x.x. x.x.' }), ...eight.slice(1)]

type Part = 'lead' | 'rhythm' | 'organ' | 'bass' | 'drums'

const TRACKS: Record<Part, PartTrack> = {
  lead: part('Lead Guitar', GUITAR, 27, 'red', [124, 70, 76]),
  rhythm: part('Rhythm Guitar', GUITAR, 27, 'green', [98, 26, 50]),
  organ: part('Organ', GUITAR, 16, 'purple', [60, 98, 30]),
  bass: part('Bass', BASS, 34, 'blue', [94, 60, 6]),
  drums: drumPart(57, 24),
}

const partA = (tune: string) => ({
  marker: 'Theme',
  bars: 8,
  parts: {
    lead: lead(`<f> ${tune}`),
    rhythm: gtr(`<mf> ${chop(A)}`),
    organ: organ(`<p> ${held(A)}`),
    bass: bass(`<f> ${run(A)}`),
    drums: eight,
  },
})
const partB = {
  marker: 'Open water',
  bars: 8,
  parts: {
    lead: lead(`<f> ${TUNE_B}`),
    rhythm: gtr(`<mf> ${chop(B)}`),
    organ: organ(`<mp> ${held(B)}`),
    bass: bass(`<f> ${run(B)}`),
    drums: crashIn,
  },
}

const SECTIONS: Section<Part>[] = [
  {
    marker: 'Intro',
    bars: 4,
    bpm: 168,
    parts: {
      lead: lead('w:- | w:- | <f> {tremolo picking} w:B3z | h:D#4z h:F#4z'),
      bass: bass(
        'w:- | w:- | <f> e:B1 e:B1 e:B1 e:B1 e:B1 e:B1 e:B1 e:B1 | e:B1 e:B1 e:A1 e:A1 e:G1 e:G1 e:F#1 e:F#1',
      ),
      drums: [toms(), toms(), toms(), toms('XXXX')],
    },
  },
  partA(TUNE_A),
  partA(TUNE_A),
  partB,
  partA(TUNE_A_HIGH),
  {
    marker: 'Tom-toms',
    bars: 4,
    parts: {
      lead: lead('<mf> w:- | w:- | {slide} h:B4s h:E4~ | h:E5s h:B4~'),
      drums: [toms(), toms('x.X.'), toms(), toms('XXXX')],
    },
  },
  {
    marker: 'Organ solo',
    bars: 8,
    parts: {
      organ: organ(ORGAN_SOLO),
      rhythm: gtr(`<mf> ${chop(A)}`),
      bass: bass(`<f> ${run(A)}`),
      drums: crashIn,
    },
  },
  partB,
  partA(TUNE_A_HIGH),
  {
    marker: 'Ending',
    bars: 5,
    parts: {
      lead: lead(
        '<f> h.:E5z e:F#5 e:G5 | h.:F#5z e:E5 e:D5 | h.:E5z e:D5 e:C5 | q:B4 q:C5 q:D#5 q:F#5 | {let it ring} w:E4+B4+E5r',
      ),
      rhythm: gtr(`<mf> ${chop(['Em', 'D', 'C'])} | [B7] q:D! q:D! q:D! q:D! | [Em] w:Dr`),
      organ: organ(`<mp> ${held(['Em', 'D', 'C', 'B7', 'Em'])}`),
      bass: bass(`<f> ${run(['Em', 'D', 'C'])} | q:B1 q:A1 q:G1 q:F#1 | w:E1`),
      drums: [
        ...eight.slice(0, 3),
        drumBar({ snare: 'X... X... X... XXXX', kick: 'x... x... x... x...' }, loud),
        lastHit(),
      ],
    },
  },
]

export function buildSurf(): Arrangement {
  return arrange<Part>(
    { title: 'Thirteen Breakers', subtitle: 'Surf instrumental in E minor' },
    { fifths: 1, minor: true },
    TRACKS,
    SECTIONS,
  )
}
