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
 * "Paper Moons Underwater": psychedelic rock in E dorian, 104 BPM, written for SereneTab. A
 * sitar over an organ drone, a circling riff, a refrain that turns into a waltz (3/4), and a
 * jam in which fuzz guitar and sitar answer each other.
 */

const SHAPES = {
  Em7: '022030',
  A: 'x02220',
  G: '320003',
  D: 'xx0232',
  C: 'x32010',
  B7: 'x21202',
  Em: '022000',
}

const gtr = (text: string, quarters = 4) => line(GUITAR, text, { position: 7, shapes: SHAPES, quarters })
const fuzz = (text: string, quarters = 4) => line(GUITAR, `<f> ${text}`, { position: 12, quarters })
const sitar = (text: string) => line(GUITAR, text, { position: 7 })
const organ = (text: string, quarters = 4) => line(GUITAR, text, { quarters })
const bass = (text: string, quarters = 4) => line(BASS, text, { position: 0, quarters })

const RIFF = `
  e:E3 e:G3 s:A3h s:B3 e:D4 e:B3 e:A3 e:G3 e:E3 |
  e:E3 e:G3 s:A3h s:B3 e:D4 q:E4~ e:D4 e:B3`
const RIFF_BASS = `
  q.:E1! e:E1 q:G1 e:A1 e:B1 | q.:E1! e:E1 e:E2 e:D2 e:B1 e:G1`
const again = (count: number, text: string) => Array(count).fill(text).join('|')

const swirl = (chord: string, strings: string) =>
  `[${chord}] ` + [...strings].map((string) => `e:${string}r`).join(' ')
const verseGuitar = gtr(`
  <mp> {let ring} ${swirl('Em7', '64321234')} | ${swirl('A', '54321234')} | ${swirl('Em7', '64321234')} | ${swirl('A', '54321234')} |
  ${swirl('G', '64321234')} | ${swirl('D', '43212321')} | ${swirl('A', '54321234')} | ${swirl('B7', '54321234')}`)

const verseSitar = sitar(`
  <mf> q.:B4/~ e:A4 q:G4 e:F#4 e:E4 | h:A4~ e:- e:G4 e:A4 e:C#5 |
  q.:B4/~ e:D5 q:B4 e:A4 e:G4 | h.:E4~ q:- |
  q:D5/ q:B4 e:G4 e:A4 q:B4~ | q.:A4 e:F#4 h:D4~ |
  e:E4 e:F#4 e:G4 e:A4 q:C#5~ q:A4 | h:B4~ q:D#5/2 q:F#5/1`)

const waltz = (chord: string) => `[${chord}] q:Rr! e:3r e:2r e:1r e:2r`
const refrainGuitar = gtr(`<mf> ${['C', 'G', 'D', 'Em', 'C', 'G', 'A', 'B7'].map(waltz).join('|')}`, 3)
const refrainFuzz = fuzz(
  `h:E5~ q:G5 | h:D5~ q:B4 | q:A4 q:D5 q:F#5 | h.:E5~ |
   h:E5~ q:G5 | @15 h:B5~ q:A5 | @12 q:G5 q:E5 q:C#5 | h.:D#5~`,
  3,
)
const refrainOrgan = organ(
  `<mf> h.:C4+E4+G4 | h.:B3+D4+G4 | h.:A3+D4+F#4 | h.:B3+E4+G4 |
   h.:C4+E4+G4 | h.:B3+D4+G4 | h.:C#4+E4+A4 | h.:B3+D#4+A4`,
  3,
)
const refrainBass = bass(
  `<mf> h:C2! q:E2 | h:G1 q:B1 | h:D2 q:A1 | h:E1 q:B1 | h:C2! q:E2 | h:G1 q:B1 | h:A1 q:C#2 | q:B1 q:A1 q:F#1`,
  3,
)

// The jam: two bars fuzz, two bars sitar, then both in thirds
const REST2 = 'w:- | w:-'
const jamFuzz = fuzz(`
  {jam: two bars each} q:A4^~ e:B4 e:D5 q:E5~ e:D5h e:B4 | e:A4h e:G4 e:E4 e:G4 h:E4~ | ${REST2} |
  q:D5^~ e:D5^ e:B4 e3:D5h e3:B4 e3:A4 q:B4~ | e:G5h e:E5 e:D5h e:B4 e:A4h e:G4 q:E4~ | ${REST2} |
  @15 <ff> q:A5^~ e:G5 e:E5 q:A5^~ e:G5 e:E5 | s:B5 s:A5h s:G5 s:E5 s:B5 s:A5h s:G5 s:E5 h:D5^~ |
  {together} e:E5 e:F#5 e:G5 e:A5 q:B5~ q:A5 | @12 e:G5 e:F#5h e:E5 e:D5 h:E5~`)
const jamSitar = line(
  GUITAR,
  `${REST2} | <f> s:E5 s:D5 s:B4 s:D5 s:E5 s:D5 s:B4 s:D5 e:E5 e:F#5 q:G5~ | e:F#5 e:E5 e:D5 e:C#5 h:B4~ |
   ${REST2} | {tremolo picking} h:B4z h:D5z | h:C#5z h:E5z | ${REST2} |
   e:C#5 e:D5 e:E5 e:F#5 q:G5~ q:F#5 | e:E5 e:D5h e:C#5 e:B4 h:B4~`,
  { position: 12 },
)

const DRONE = 'w:E3+B3+E4'
const groove = (more: DrumGrid = {}) =>
  drumBar({ hat: 'x.x. x.x. x.x. x.x.', snare: '.... X..o .o.. X...', kick: 'x..x ..x. ..x. ....', ...more })
const grooveCrash = () => groove({ hat: '..x. x.x. x.x. x.x.', crash: 'X... .... .... ....' })
const grooveOpen = () => groove({ hat: 'x.x. x.x. x.x. x...', open: '.... .... .... ..x.' })
const tomPulse = (dynamic: string) =>
  drumBar(
    { floor: 'x... ..x. x... ....', tomMid: '.... x... .... x.x.', kick: 'x... .... x... ....' },
    { dynamic },
  )
const ride = (crash = false) =>
  drumBar(
    {
      ride: crash ? '..x. x.x. x.x. x.x.' : 'x.x. x.x. x.x. x.x.',
      crash: crash ? 'X... .... .... ....' : '.',
      snare: '.... X..o .o.. X..o',
      kick: 'x..x ..x. x.x. ..x.',
    },
    { dynamic: 'f' },
  )
const tumble = () =>
  drumBar(
    {
      snare: 'X.xx .... .... ....',
      tomHigh: '.... xxx. .... ....',
      tomLow: '.... .... xxx. ....',
      floor: '.... .... .... xxXX',
      kick: 'x... x... x... x...',
    },
    { dynamic: 'f' },
  )
const waltzDrums = (crash = false) =>
  drumBar(
    {
      crash: crash ? 'X... .... ....' : '.',
      ride: crash ? '.... x.x. x.x.' : 'x... x.x. x.x.',
      snare: '.... .... x...',
      kick: 'x... ..x. ....',
    },
    { quarters: 3 },
  )
const waltzFill = () =>
  drumBar(
    { snare: 'x.xx .... ....', tomHigh: '.... xxxx ....', floor: '.... .... xxXX', kick: 'x... x... x...' },
    { quarters: 3, dynamic: 'f' },
  )

type Part = 'guitar' | 'fuzz' | 'sitar' | 'organ' | 'bass' | 'drums'

const verse = {
  marker: 'Verse',
  bars: 8,
  parts: {
    guitar: verseGuitar,
    sitar: verseSitar,
    organ: organ(
      `<p> w:G3+D4+B4 | w:A3+C#4+E4 | w:G3+D4+B4 | w:A3+C#4+E4 | w:G3+B3+D4 | w:A3+D4+F#4 | w:A3+C#4+E4 | w:A3+B3+D#4`,
    ),
    bass: bass(`<mf> q.:E1 e:E1 q:B1 e:D2 e:B1 | q.:A1 e:A1 q:E2 e:C#2 e:A1 | q.:E1 e:E1 q:B1 e:D2 e:B1 | q.:A1 e:A1 q:E2 e:G1 e:F#1 |
      q.:G1 e:G1 q:D2 e:B1 e:G1 | q.:D2 e:D2 q:A1 e:F#2 e:D2 | q.:A1 e:A1 q:E2 e:C#2 e:A1 | q.:B1 e:B1 q:F#1 e:A1 e:F#1`),
    drums: [grooveCrash(), groove(), groove(), grooveOpen(), groove(), groove(), groove(), tumble()],
  },
}
const refrain = {
  marker: 'Refrain (3/4)',
  bars: 8,
  quarters: 3,
  parts: {
    guitar: refrainGuitar,
    fuzz: refrainFuzz,
    organ: refrainOrgan,
    bass: refrainBass,
    drums: [
      waltzDrums(true),
      ...times(3, [waltzDrums()]),
      waltzDrums(true),
      ...times(2, [waltzDrums()]),
      waltzFill(),
    ],
  },
}
const riff = (bars: 4 | 8) => ({
  marker: 'Riff',
  bars,
  parts: {
    guitar: gtr(`<f> ${again(bars / 2, RIFF)}`),
    organ: organ(`<mp> ${again(bars / 2, 'w:G3+B3+E4 | w:A3+C#4+E4')}`),
    bass: bass(`<f> ${again(bars / 2, RIFF_BASS)}`),
    drums: times(bars / 4, [grooveCrash(), groove(), groove(), grooveOpen()]),
  },
})

const TRACKS: Record<Part, PartTrack> = {
  guitar: {
    name: 'Electric Guitar',
    strings: GUITAR,
    program: 27,
    color: COLORS.green,
    mix: { volume: 100, balance: 30, reverb: 34, chorus: 70 },
  },
  fuzz: {
    name: 'Fuzz Guitar',
    strings: GUITAR,
    program: 30,
    color: COLORS.red,
    mix: { volume: 95, balance: 88, reverb: 52 },
    amp: { enabled: true, drive: 0.85, tone: 0.35, cabinet: 'small' },
  },
  sitar: {
    name: 'Sitar',
    strings: GUITAR,
    program: 104,
    color: COLORS.orange,
    mix: { volume: 84, balance: 72, reverb: 46 },
  },
  organ: {
    name: 'Organ',
    strings: GUITAR,
    program: 16,
    color: COLORS.purple,
    mix: { volume: 52, balance: 54, reverb: 50, chorus: 60 },
  },
  bass: {
    name: 'Bass',
    strings: BASS,
    program: 33,
    color: COLORS.blue,
    mix: { volume: 76, balance: 63 },
  },
  drums: {
    name: 'Drums',
    strings: DRUM_STRINGS,
    program: 0,
    drums: true,
    color: COLORS.grey,
    mix: { volume: 60, balance: 63, reverb: 26 },
  },
}

const SECTIONS: Section<Part>[] = [
  {
    marker: 'Drone',
    bars: 8,
    bpm: 104,
    parts: {
      guitar: gtr(
        `w:- | w:- | w:- | w:- | <p> {volume swells} w:B3+E4+G4< | w:A3+E4+A4< | w:B3+E4+G4< | @5 w:A3+D4+F#4<`,
      ),
      sitar: sitar(
        `w:- | w:- | <mp> h:E4~ q:G4 q:F#4 | h.:E4~ q:D4 | q:E4 e:F#4 e:G4 h:A4~ | q:B4~ e:A4 e:G4 h:A4~ | q:B4 q:D5 h:C#5~ | h:B4~ e:A4 e:G4 q:F#4`,
      ),
      organ: organ(`<p> ${DRONE}< | w:= | w:= | w:= | ${DRONE} | w:= | w:= | w:=`),
      drums: [...drumRest(4), ...times(2, [tomPulse('p')]), tomPulse('mp'), tomPulse('mf')],
    },
  },
  riff(8),
  verse,
  refrain,
  riff(4),
  {
    marker: 'Jam',
    bars: 12,
    parts: {
      guitar: gtr(`<mf> ${again(6, RIFF)}`),
      fuzz: jamFuzz,
      sitar: jamSitar,
      organ: organ(`<mp> ${again(6, 'w:G3+B3+E4 | w:A3+C#4+E4')}`),
      bass: bass(`<f> ${again(6, RIFF_BASS)}`),
      drums: [
        ride(true),
        ride(),
        ride(),
        ride(),
        ride(true),
        ride(),
        ride(),
        ride(),
        ride(true),
        ride(),
        ride(true),
        tumble(),
      ],
    },
  },
  refrain,
  {
    marker: 'Drone',
    bars: 6,
    bpm: 92,
    parts: {
      guitar: gtr(
        `<p> w:B3+E4+G4< | w:A3+E4+A4< | w:B3+E4+G4< | @5 w:A3+D4+F#4< | {natural harmonics} h:E3/6n h:B4/2n | w:E5/1n`,
      ),
      sitar: sitar(
        `<mp> q.:B4/~ e:A4 q:G4 e:F#4 e:E4 | h:A4~ h:G4 | q:B4 q:A4 h:G4~ | h.:E4~ q:D4 | w:E4~ | w:=`,
      ),
      organ: organ(`<p> ${DRONE} | w:= | w:= | w:= | ${DRONE} | w:=`),
      bass: bass(`<mp> w:E1 | w:E1 | w:E1 | w:D2 | w:E1r | w:=`),
      drums: [tomPulse('mp'), tomPulse('p'), tomPulse('p'), ...drumRest(3)],
    },
  },
]

export function buildPsychedelic(): Arrangement {
  return arrange<Part>(
    { title: 'Paper Moons Underwater', subtitle: 'Psychedelic rock in E dorian' },
    { fifths: 2 },
    TRACKS,
    SECTIONS,
  )
}

function drumRest(count: number) {
  return times(count, [drumBar({})])
}
