import { BASS, GUITAR } from '../songBuilder'
import {
  arrange,
  type Arrangement,
  COLORS,
  DRUM_STRINGS,
  drumBar,
  type DrumGrid,
  type GridOptions,
  line,
  type PartTrack,
  type Section,
} from '../songNotation'

/**
 * "Highway Lanterns": classic rock in A mixolydian, 118 BPM, written for SereneTab.
 *
 *   Intro   riff, guitar and hats, then the band            8 bars
 *   Verse   | A | A | G | D | A | A | F#m | E |             8
 *   Chorus  | D | A | E | F#m | D | A | D E | A |           8
 *   Riff, Verse, Chorus again, Solo (12), Chorus, Outro
 */

const RIFF = `
  q:A2+E3+A3! e:- e:A2+E3+A3 e:D3+A3+D4 q:D3+A3+D4 e:A2p |
  q:G2+D3+G3! e:- e:D3+A3+D4 q:D3+A3+D4 e:C3h e:C#3`
const riff = (times: number) => Array(times).fill(RIFF).join('|')

const gtr = (text: string) => line(GUITAR, text, { position: 0, shapes: SHAPES })
const lead = (text: string) => line(GUITAR, `<f> ${text}`, { position: 5 })
const organ = (text: string) => line(GUITAR, text)
const bass = (text: string) => line(BASS, text, { position: 0 })

const SHAPES = {
  A: 'x02220',
  G: '320033',
  D: 'xx0232',
  'F#m': '244222',
  E: '022100',
}

/** Palm-muted eighths with the chord leaned on ahead of beat 3 and on 4. */
const push = (chord: string, root: string, stab: string) =>
  `[${chord}] e:${root}p e:${root}p e:${stab}! e:${root}p e:${root}p e:${stab}! q:${stab}`
const verseRhythm = gtr(`
  <mf> ${push('A', 'A2', 'A2+E3+A3')} | % | ${push('G', 'G2', 'G2+D3+G3')} | ${push('D', 'D3', 'D3+A3+D4')} |
  ${push('A', 'A2', 'A2+E3+A3')} | % | ${push('F#m', 'F#2', 'F#2+C#3+F#3')} |
  [E] e:E2p e:E2p e:E2+B2+E3! e:E2p q:E2+B2+E3! q:E2+B2+E3!`)

const open = (chord: string) => `[${chord}] q:D! e:D e:U q:U! e:D e:U`
const pushed = (chord: string) => `[${chord}] q:D! e:D q:U e:U e:D! e:U`
const chorusRhythm = gtr(`
  <f> ${open('D')} | ${pushed('A')} | ${open('E')} | ${pushed('F#m')} |
  ${open('D')} | ${pushed('A')} | [D] q:D! e:D e:U [E] q:D! e:D! e:U | [A] q:D! e:D q:U e:U q:D`)

const verseMelody1 = lead(`
  e:- e:E4/ e:A4 e:B4 q.:C#5~ e:B4 | q:A4 e:F#4 e:E4 h:E4~ |
  e:- e:D4 e:G4 e:A4 q.:B4~ e:A4 | q:F#4 e:E4 e:D4 h:F#4~ |
  e:- e:E4/ e:A4 e:B4 @9 q:C#5 q:E5~ | e:D5 e:C#5 q:B4 h:A4~ |
  @5 e:- e:F#4 e:A4 e:B4 q:C#5 e:B4h e:A4 | h.:B4~ q:-`)
/** The second time around it starts higher and leaves more air. */
const verseMelody2 = lead(`
  @9 e:- e:A4 e:C#5 e:D5 q.:E5~ e:C#5 | q:B4 e:A4 e:B4 h:A4~ |
  @5 e:- e:D4 e:G4 e:B4 q.:D5/2~ e:B4 | q:A4 e:F#4 e:D4 h:F#4~ |
  @9 e:- e:A4 e:C#5 e:E5 q:F#5 q:E5~ | e:D5 e:C#5 e:B4 e:C#5 h:A4~ |
  @5 q:A4 e:F#4 e:A4 q:C#5 e:B4h e:A4 | q:B4 q:G#4 h:E4~`)
const chorusMelody = lead(`
  @10 q:F#5! e:F#5h e:E5 q:D5 e:E5 e:F#5 | q.:E5~ e:C#5 h:A4~ |
  @9 q:G#4 e:B4 e:C#5 q:B4 e:G#4 e:B4 | h.:A4~ q:- |
  @10 q:F#5! e:F#5h e:E5 q:D5 e:E5 e:F#5 | @14 q.:E5 e:F#5 h:A5~ |
  @10 e:F#5h e:E5 e:D5 e:F#5 e:E5 e:D5 e:B4 e:G#4/3 | h.:A4~ q:-`)

const solo = lead(`
  {solo} q:D4^~ e:E4 e:A4 q:C5c e:A4 e:G4 | e:E4 e:D4h e:C4 e:D4 h:A3~ |
  s:B4h s:A4 s:G4h s:E4 q:D4^~ e:G4 e:A4 q:B4~ | e:A4 e:F#4 e:D4 e:F#4 h:A4~ |
  @14 <ff> e:C#5 e:E5 e:F#5 e:A5 q:B5^~ q:A5 |
  {triplets} e3:A5h e3:F#5 e3:E5 e3:F#5 e3:E5 e3:C#5 h:E5~ |
  @12 q:D5s e:E5/2 e:G5 q.:G5~ e:E5 | e:D5h e:C5 e:A4 e:F#4 h:A4~ |
  @9 s:C#5 s:B4h s:A4 s:F#4 s:C#5 s:B4h s:A4 s:F#4 s:E5h s:C#5 s:B4h s:A4 q:C#5~ |
  @10 e:D5 e:E5 q:F#5~ e:E5h e:D5 q:A4~ |
  @12 q:D5^~ e:E5 e:D5h e:B4 e:A4 q:B4~ | e:E5 e:F#5 @15 e:G#5 e:A5 h:B5~`)

const PADS: Record<string, string> = {
  A: 'C#4+E4+A4',
  G: 'B3+D4+G4',
  D: 'D4+F#4+A4',
  'F#m': 'C#4+F#4+A4',
  E: 'B3+E4+G#4',
}
const held = (...chords: string[]) => chords.map((chord) => `w:${PADS[chord]}`).join('|')
/** With the riff: into the D chord ahead of beat 3. */
const riffOrgan = ['A', 'G'].map((chord) => `q.:${PADS[chord]} e:${PADS.D} h:${PADS.D}`).join('|')
const stabs = (chord: string) => `q.:${PADS[chord]} e:${PADS[chord]}. h:${PADS[chord]}`
const versePad = organ(`<mp> ${held('A', 'A', 'G', 'D', 'A', 'A', 'F#m', 'E')}`)
const chorusOrgan = organ(`<mf> ${['D', 'A', 'E', 'F#m', 'D', 'A'].map(stabs).join('|')}
  | h:${PADS.D} h:${PADS.E} | ${stabs('A')}`)

const eights = (root: string, tail: string) =>
  `e:${root} e:${root} e:${root} e:${root} e:${root} e:${root} ${tail}`
const RIFF_BASS = `q:A1! e:- e:A1 e:D2 q:D2 e:A1 | q:G1! e:- e:D2 q:D2 e:C2 e:C#2`
const verseBass = bass(`
  ${eights('A1', 'e:C#2 e:E2')} | ${eights('A1', 'e:A1 e:G#1')} |
  ${eights('G1', 'e:B1 e:D2')} | ${eights('D2', 'e:C#2 e:B1')} |
  ${eights('A1', 'e:C#2 e:E2')} | ${eights('A1', 'e:G#1 e:G1')} |
  ${eights('F#1', 'e:A1 e:C#2')} | ${eights('E1', 'e:F#1 e:G#1')}`)
const chorusBass = bass(`
  q.:D2! e:D2 q:A1 e:C2 e:C#2 | q.:A1! e:A1 q:E2 e:C#2 e:A1 |
  q.:E1! e:E1 q:B1 e:G#1 e:E1 | q.:F#1! e:F#1 q:C#2 e:B1 e:C#2 |
  q.:D2! e:D2 q:F#2 e:E2 e:D2 | q.:A1! e:A1 q:C#2 e:E2 e:C#2 |
  q:D2! e:D2 e:D2 q:E1! e:E1 e:G#1 | q.:A1! e:A1 e:A1 e:B1 e:C2 e:C#2`)

const beatOf = (grid: DrumGrid, options?: GridOptions) => drumBar(grid, options)
const HATS = 'x.x. x.x. x.x. x.x.'
const rock = (more: DrumGrid = {}) =>
  beatOf({ hat: HATS, snare: '.... X... .... X...', kick: 'x... ..x. x.x. ....', ...more })
const rockPush = () => rock({ kick: 'x... ..x. x... ..x.', snare: '.... X..o .o.. X...' })
const crashed = (more: DrumGrid = {}) =>
  rock({ hat: '..x. x.x. x.x. x.x.', crash: 'X... .... .... ....', ...more })
const big = (more: DrumGrid = {}) =>
  beatOf(
    {
      ride: '..x. x.x. x.x. x.x.',
      crash: 'X... .... .... ....',
      snare: '.... X... .... X...',
      kick: 'x.x. ..x. x.x. ....',
      ...more,
    },
    { dynamic: 'f' },
  )
const ride = () =>
  beatOf({ ride: HATS, snare: '.... X... .... X..o', kick: 'x... ..x. x.x. ..x.' }, { dynamic: 'f' })
const fill = () =>
  beatOf(
    {
      hat: 'x.x. x.x. .... ....',
      kick: 'x... ..x. x... x...',
      snare: '.... X... xxxX ....',
      tomHigh: '.... .... .... xx..',
      tomLow: '.... .... .... ..xx',
    },
    { dynamic: 'f' },
  )
const shortFill = () =>
  rock({ snare: '.... X... .... X.xx', kick: 'x... ..x. x.x. ....', hat: 'x.x. x.x. x.x. x...' })
const verseDrums = [crashed(), rockPush(), rock(), rockPush(), rock(), rockPush(), rock(), fill()]
const chorusDrums = [big(), ride(), ride(), ride(), big(), ride(), ride(), fill()]

const verse = (melody: typeof verseMelody1): Section<Part> => ({
  marker: 'Verse',
  bars: 8,
  parts: { rhythm: verseRhythm, lead: melody, organ: versePad, bass: verseBass, drums: verseDrums },
})
const chorus: Section<Part> = {
  marker: 'Chorus',
  bars: 8,
  parts: {
    rhythm: chorusRhythm,
    lead: chorusMelody,
    organ: chorusOrgan,
    bass: chorusBass,
    drums: chorusDrums,
  },
}
type Part = 'rhythm' | 'lead' | 'organ' | 'bass' | 'drums'

const TRACKS: Record<Part, PartTrack> = {
  rhythm: {
    name: 'Rhythm Guitar',
    strings: GUITAR,
    program: 29,
    color: COLORS.green,
    mix: { volume: 88, balance: 34, reverb: 12 },
  },
  lead: {
    name: 'Lead Guitar',
    strings: GUITAR,
    program: 29,
    color: COLORS.red,
    mix: { volume: 112, balance: 76, reverb: 30 },
  },
  organ: {
    name: 'Organ',
    strings: GUITAR,
    program: 18,
    color: COLORS.purple,
    mix: { volume: 50, balance: 98, reverb: 24, chorus: 20 },
  },
  bass: {
    name: 'Bass',
    strings: BASS,
    program: 34,
    color: COLORS.blue,
    mix: { volume: 92, balance: 63 },
  },
  drums: {
    name: 'Drums',
    strings: DRUM_STRINGS,
    program: 0,
    drums: true,
    color: COLORS.grey,
    mix: { volume: 65, balance: 63, reverb: 14 },
  },
}

const SECTIONS: Section<Part>[] = [
  {
    marker: 'Intro',
    bars: 4,
    bpm: 118,
    parts: {
      rhythm: gtr(`<f> {the riff} ${riff(2)}`),
      drums: [
        beatOf({ hat: 'x... x... x... x...' }, { dynamic: 'mp' }),
        beatOf({ hat: 'x... x... x... x...' }, { dynamic: 'mp' }),
        beatOf({ hat: HATS, kick: 'x... .... x... ....' }),
        beatOf({ hat: 'x.x. x.x. .... ....', kick: 'x... .... x... x...', snare: '.... .... x.x. xxXX' }),
      ],
    },
  },
  {
    marker: 'Riff',
    bars: 4,
    parts: {
      rhythm: gtr(`<f> ${riff(2)}`),
      lead: lead(`w:- | h:- e:C5c e:A4h e:G4 e:E4 | w:- | h:- s:D4 s:E4 s:F#4 s:A4 q:D5/2~`),
      organ: organ(`<mf> ${riffOrgan} | ${riffOrgan}`),
      bass: bass(`<f> ${RIFF_BASS} | ${RIFF_BASS}`),
      drums: [crashed(), rockPush(), rock(), shortFill()],
    },
  },
  verse(verseMelody1),
  chorus,
  {
    marker: 'Riff',
    bars: 4,
    parts: {
      rhythm: gtr(`<f> ${riff(2)}`),
      lead: lead(`w:- | h:- e:G4 e:A4 q:C5c | w:- | q:- s:A4h s:G4 s:E4 s:D4 h:E4~`),
      organ: organ(`<mf> ${riffOrgan} | ${riffOrgan}`),
      bass: bass(`<f> ${RIFF_BASS} | ${RIFF_BASS}`),
      drums: [crashed(), rockPush(), rock(), shortFill()],
    },
  },
  verse(verseMelody2),
  chorus,
  {
    marker: 'Solo',
    bars: 12,
    parts: {
      rhythm: gtr(`
      <mf> ${push('A', 'A2', 'A2+E3+A3')} | % | ${push('G', 'G2', 'G2+D3+G3')} | ${push('D', 'D3', 'D3+A3+D4')} |
      ${push('A', 'A2', 'A2+E3+A3')} | % | ${push('G', 'G2', 'G2+D3+G3')} | ${push('D', 'D3', 'D3+A3+D4')} |
      <f> ${open('F#m')} | ${open('D')} | ${open('E')} | [E] q:D! q:D! q:D! e:D! e:U`),
      lead: solo,
      organ: organ(`<mf> ${held('A', 'A', 'G', 'D', 'A', 'A', 'G', 'D', 'F#m', 'D', 'E', 'E')}`),
      bass: bass(`
      <f> ${eights('A1', 'e:C#2 e:E2')} | ${eights('A1', 'e:A1 e:G#1')} | ${eights('G1', 'e:B1 e:D2')} | ${eights('D2', 'e:C#2 e:B1')} |
      ${eights('A1', 'e:C#2 e:E2')} | ${eights('A1', 'e:A1 e:G#1')} | ${eights('G1', 'e:B1 e:D2')} | ${eights('D2', 'e:F#2 e:E2')} |
      ${eights('F#1', 'e:A1 e:C#2')} | ${eights('D2', 'e:C#2 e:D2')} | ${eights('E2', 'e:D2 e:B1')} | q:E1! q:E1! q:E1! e:G1 e:G#1`),
      drums: [
        big(),
        ride(),
        ride(),
        ride(),
        big(),
        ride(),
        ride(),
        ride(),
        big(),
        ride(),
        big(),
        beatOf(
          { crash: 'X... X... .... ....', kick: 'x... x... x... x...', snare: '.... .... xxxx XXXX' },
          { dynamic: 'f' },
        ),
      ],
    },
  },
  chorus,
  {
    marker: 'Outro',
    bars: 5,
    parts: {
      rhythm: gtr(`<f> ${riff(2)} | [A] w:Dr!`),
      lead: lead(
        `h:- e:C5c e:A4h e:G4 e:E4 | w:- | q:D4^~ e:E4 e:A4 q:C5c e:A4h e:G4 | e:E4 e:D4h e:C4 e:D4 h:A3~ | w:A3+E4+A4r~`,
      ),
      organ: organ(`<mf> ${riffOrgan} | ${riffOrgan} | w:${PADS.A}`),
      bass: bass(`<f> ${RIFF_BASS} | ${RIFF_BASS} | w:A1r`),
      drums: [
        big(),
        ride(),
        big(),
        fill(),
        beatOf({ crash: 'X... .... .... ....', kick: 'x... .... .... ....' }, { dynamic: 'f' }),
      ],
    },
  },
]

export function buildClassicRock(): Arrangement {
  return arrange<Part>(
    { title: 'Highway Lanterns', subtitle: 'Classic rock in A' },
    { fifths: 3 },
    TRACKS,
    SECTIONS,
  )
}
