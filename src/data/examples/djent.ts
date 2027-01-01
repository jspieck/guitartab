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
 * "Parallax Engine": progressive metal (djent) in A minor for a seven-string in drop A, 128 BPM,
 * written for SereneTab. The low riffs run in groups of three sixteenths against a steady
 * 4/4 from the cymbals; between them clean chords, an interlude in 5/4 and a legato solo.
 *
 *   Chorus, solo  | F | G | Am | Em |
 */

const SEVEN = [33, 40, 45, 50, 55, 59, 64]
const BASS_FIVE = [21, 28, 33, 38, 43]
/** From the seventh string up. */
const SHAPES = { 'Am(add9)': 'xx02410', Fmaj7: 'xxx3210', G: 'x320003', Em9: 'x022002' }
const CLEAN = ['Am(add9)', 'Fmaj7', 'G', 'Em9']

const riff = riffOn(SEVEN)
const bass = riffBass(BASS_FIVE)
const lead = (text: string, quarters = 4) => line(SEVEN, `<f> ${text}`, { position: 8, quarters })
const clean = (text: string, quarters = 4) => line(SEVEN, text, { shapes: SHAPES, quarters })
const pad = (text: string, quarters = 4) => line(GUITAR, text, { quarters })

/** Four groups of three sixteenths, then a beat to land on. */
const THREES = 'e:M0! s:M0 e:M0! s:M0 e:M0! s:M0 e:M0! s:M0'
const SPLIT = 's:M0 s:M0 s:- s:M0 s:M0 s:- s:M0 s:M0 s:- s:M0'
const MAIN = `
  ${THREES} q:P1! | ${THREES} s:N12 s:N13 s:N12 s:N10 | ${THREES} q:P3! | ${SPLIT} q.:P5!~`
const VERSE = `
  e:M0! s:M0 e:M0! s:M0 q.:- e:M0! s:M0 s:M0 | e:M0! s:M0 e:M0! s:M0 q.:- q:P3! |
  e:M0! s:M0 e:M0! s:M0 q.:- e:M0! s:M0 s:M0 | e:M0! s:M0 e:M0! s:M0 q:- e:P1! q:P0!`
const wide = (fret: number) => `q.:P${fret}! q.:P${fret} s:M${fret} s:M${fret} s:M${fret} s:M${fret}`
const CHORUS = [8, 10, 12, 7, 8, 10, 12, 7].map(wide).join('|')
const CHORUS_TUNE = `
  q.:A4! e:C5 h:E5~ | q.:D5 e:B4 h:D5~ | @12 q.:C5! e:E5 h:A5~ | q.:G5 e:E5 h:B4~ |
  q.:A4! e:C5 h:E5~ | q.:D5 e:B4 h:G5~ | q:E5 q:A5 q:G5 q:E5 | h.:E5~ q:B4`
const BREAK = `
  e:M0! e:- s:M0 s:M0 e:- e:M0! e:- q:P1!~ | e:M0! e:- s:M0 s:M0 e:- s:M0 s:M0 s:M0 s:- q:P6!~ |
  e:M0! e:- s:M0 s:M0 e:- e:M0! e:- q:P1!~ | s:M0 s:M0 s:- s:M0 s:M0 s:- s:M0 s:M0 h:P3!~`

const SOLO = `
  @10 {legato solo} q:E5~ s:C5h s:D5h s:E5h s:G5 h:E5~ |
  s:D5h s:B4 s:G4h s:B4 s:D5h s:E5h s:D5 s:B4 q:A4 e:B4 e:D5 |
  e3:E5h e3:D5h e3:C5 e3:D5h e3:C5h e3:A4 q.:C5~ e:A4 | h.:A4^~ q:- |
  @12 s:A4h s:C5 s:E5h s:A5 s:G5h s:E5 s:C5h s:A4 q:C5 q:E5~ |
  @14 s:B4h s:D5 s:G5h s:B5 s:A5h s:G5 s:D5h s:B4 q:D5 q:G5~ |
  {tapping} ${Array(4).fill('e3:C6/1th e3:E5/1h e3:A5/1').join(' ')} | @14 h:B5~ h:G5~`

const ring = (chords: string[]) =>
  chords.map((chord) => `[${chord}] e:Rr e:3r e:2r e:1r e:3r e:2r e:1r e:2r`).join('|')
/** The same hand in five. */
const ringFive = (chords: string[]) =>
  chords.map((chord) => `[${chord}] e:Rr e:3r e:2r e:1r e:2r e:3r e:Rr e:2r e:1r e:2r`).join('|')

const loud = { dynamic: 'f' }
/** Cymbals in quarters, the snare on three, the kick with the guitars. */
const half = (kick: string, more: DrumGrid = {}) =>
  drumBar({ hat: 'x... x... x... x...', snare: '.... .... X... ....', kick, ...more }, loud)
const crashed = { crash: 'X... .... .... ....', hat: '.... x... x... x...' }
const mainDrums = (first = true) => [
  half('x.xx .xx. xx.x x...', first ? crashed : {}),
  half('x.xx .xx. xx.x ....', { snare: '.... .... X... .xXX' }),
  half('x.xx .xx. xx.x x...'),
  half('xx.x x.xx .xx. ....', { snare: '.... .... X... x.xx' }),
]
const verseDrums = [
  half('x.xx .x.. .... x.xx'),
  half('x.xx .x.. .... x...'),
  half('x.xx .x.. .... x.xx'),
  half('x.xx .x.. ..x. x...', { snare: '.... .... X... .oX.' }),
]
const open = (crash = false) =>
  drumBar(
    {
      ride: crash ? '.... x... x... x...' : 'x... x... x... x...',
      crash: crash ? 'X... .... .... ....' : '.',
      snare: '.... .... X... ....',
      kick: 'x..x ..x. ..xx xxxx',
    },
    loud,
  )
const fill = () =>
  drumBar(
    {
      snare: 'X..x ..x. .... XX..',
      tomHigh: '.... x..x .... ....',
      floor: '.... .... x.xx ..XX',
      kick: '.xx. .x.. .x.. x...',
    },
    { dynamic: 'ff' },
  )
const china = (kick: string, more: DrumGrid = {}) =>
  drumBar({ china: 'X... x... x... x...', snare: '.... .... X... ....', kick, ...more }, { dynamic: 'ff' })
const breakDrums = [
  china('x... xx.. x... x...'),
  china('x... xx.. xxx. x...'),
  china('x... xx.. x... x...'),
  china('xx.x x.xx x... ....'),
]
const chorusDrums = [open(true), open(), open(), open(), open(true), open(), open(), fill()]
const silent = drumBar({})

type Part = 'guitar1' | 'guitar2' | 'lead' | 'clean' | 'pad' | 'bass' | 'drums'

const PAD_CHORUS = pad(`<mf> ${times(2, ['w:A3+C4 | w:B3+D4 | w:C4+E4 | w:B3+E4']).join('|')}`)
const chorus = {
  marker: 'Chorus',
  bars: 8,
  parts: {
    guitar1: riff(CHORUS),
    guitar2: riff(CHORUS),
    lead: lead(CHORUS_TUNE),
    pad: PAD_CHORUS,
    bass: bass(CHORUS),
    drums: chorusDrums,
  },
}

const TRACKS: Record<Part, PartTrack> = {
  guitar1: {
    name: 'Guitar 1 (7-string)',
    strings: SEVEN,
    program: 30,
    color: COLORS.green,
    mix: { volume: 96, balance: 10, reverb: 2 },
  },
  guitar2: {
    name: 'Guitar 2 (7-string)',
    strings: SEVEN,
    program: 30,
    color: COLORS.orange,
    mix: { volume: 96, balance: 117, reverb: 2 },
  },
  lead: {
    name: 'Lead Guitar (7-string)',
    strings: SEVEN,
    program: 30,
    color: COLORS.red,
    mix: { volume: 112, balance: 66, reverb: 48 },
  },
  clean: {
    name: 'Clean Guitar (7-string)',
    strings: SEVEN,
    program: 27,
    color: COLORS.purple,
    mix: { volume: 110, balance: 46, reverb: 60, chorus: 56 },
  },
  pad: {
    name: 'Synth Pad',
    strings: GUITAR,
    program: 89,
    color: COLORS.purple,
    mix: { volume: 54, balance: 74, reverb: 60 },
  },
  bass: {
    name: 'Bass (5-string)',
    strings: BASS_FIVE,
    program: 34,
    color: COLORS.blue,
    mix: { volume: 96, balance: 63 },
  },
  drums: {
    name: 'Drums',
    strings: DRUM_STRINGS,
    program: 0,
    drums: true,
    color: COLORS.grey,
    mix: { volume: 58, balance: 63, reverb: 12 },
  },
}

const SECTIONS: Section<Part>[] = [
  {
    marker: 'Intro',
    bars: 4,
    bpm: 128,
    parts: {
      clean: clean(`<mp> {clean, let ring} ${ring(CLEAN)}`),
      pad: pad('<p> w:B3+E4< | w:A3+C4 | w:B3+D4 | w:B3+E4'),
      drums: [silent, silent, silent, drumBar({ snare: '.... .... .... xxXX' }, loud)],
    },
  },
  {
    marker: 'Main riff',
    bars: 8,
    parts: {
      guitar1: times(2, riff(MAIN)),
      guitar2: times(2, riff(MAIN)),
      bass: times(2, bass(MAIN)),
      drums: times(2, mainDrums()),
    },
  },
  {
    marker: 'Verse',
    bars: 8,
    parts: {
      guitar1: times(2, riff(VERSE)),
      guitar2: times(2, riff(VERSE)),
      clean: clean('<mp> w:- | w:- | w:- | w:- | [Am(add9)] h.:D q:- | w:- | [Am(add9)] h.:D q:- | w:-'),
      lead: lead(
        'q:- q.:E5~ e:D5 q:B4 | h:C5~ h:- | q:- q.:E5~ e:D5 q:C5 | h:B4~ h:- | w:- | w:- | w:- | w:-',
      ),
      bass: times(2, bass(VERSE)),
      drums: times(2, verseDrums),
    },
  },
  chorus,
  {
    marker: 'Main riff',
    bars: 4,
    parts: { guitar1: riff(MAIN), guitar2: riff(MAIN), bass: bass(MAIN), drums: mainDrums() },
  },
  {
    marker: 'Interlude in 5/4',
    bars: 8,
    quarters: 5,
    parts: {
      clean: clean(`<mp> ${ringFive([...CLEAN, ...CLEAN])}`, 5),
      lead: lead(
        `h.:- h:- | h.:- h:- | h.:- h:- | h.:- h:- |
        <mf> h.:E5~ q:B4 q:C5 | h.:A4~ h:C5 | h.:B4~ q:A4 q:B4 | h.:G4~ h:F#4`,
        5,
      ),
      pad: pad(`<p> ${times(2, ['h.:B3+E4 h:= | h.:A3+C4 h:= | h.:B3+D4 h:= | h.:B3+E4 h:=']).join('|')}`, 5),
      bass: bass(
        `h.:- h:- | h.:- h:- | h.:- h:- | h.:- h:- | h.:N12 h:N12 | h.:N8 h:N8 | h.:N10 h:N10 | h.:N7 h:N7`,
        5,
      ),
      drums: [
        ...times(4, [drumBar({}, { quarters: 5 })]),
        ...times(4, [
          drumBar(
            {
              ride: 'x... x.x. x... x... x.x.',
              kick: 'x... .... .... x... ....',
              stick: '.... .... x... .... ..x.',
            },
            { quarters: 5, dynamic: 'mp' },
          ),
        ]),
      ],
    },
  },
  {
    marker: 'Solo',
    bars: 8,
    parts: {
      guitar1: riff(CHORUS),
      guitar2: riff(CHORUS),
      lead: lead(SOLO),
      pad: PAD_CHORUS,
      bass: bass(CHORUS),
      drums: chorusDrums,
    },
  },
  {
    marker: 'Breakdown',
    bars: 8,
    parts: {
      guitar1: times(2, riff(BREAK)),
      guitar2: times(2, riff(BREAK)),
      clean: clean('<mp> w:- | w:- | w:- | w:- | [Am(add9)] h.:D q:- | w:- | [Am(add9)] h.:D q:- | w:-'),
      bass: times(2, bass(BREAK)),
      drums: [...breakDrums, ...breakDrums.slice(0, 3), fill()],
    },
  },
  chorus,
  {
    marker: 'Outro',
    bars: 9,
    parts: {
      guitar1: riff(`${MAIN} | w:P0!r | w:- | w:- | w:- | w:-`),
      guitar2: riff(`${MAIN} | w:P0!r | w:- | w:- | w:- | w:-`),
      clean: clean(`<mp> w:- | w:- | w:- | w:- | ${ring(CLEAN)} | [Am(add9)] w:Dr`),
      pad: pad('<p> w:- | w:- | w:- | w:- | w:B3+E4< | w:A3+C4 | w:B3+D4 | w:B3+E4 | w:B3+E4'),
      bass: bass(`${MAIN} | w:P0! | w:- | w:- | w:- | w:-`),
      drums: [
        ...mainDrums(),
        drumBar({ crash: 'X... .... .... ....', kick: 'x... .... .... ....' }, loud),
        ...times(4, [silent]),
      ],
    },
  },
]

export function buildDjent(): Arrangement {
  return arrange<Part>(
    { title: 'Parallax Engine', subtitle: 'Progressive metal for seven strings, drop A tuning' },
    { fifths: 0, minor: true },
    TRACKS,
    SECTIONS,
  )
}
