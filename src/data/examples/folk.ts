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
 * "Willow Ferry": a folk waltz in G, 3/4, 126 BPM, written for SereneTab. Two sixteen-bar tunes,
 * first on the flute over fingerpicked guitar, then again with the fiddle in harmony.
 *
 *   Intro (8)  ||: A (16) :||  B (16)  A (16)  B (16)  Outro (8)
 */

const VIOLIN = [55, 62, 69, 76]
const SHAPES = {
  G: '320003',
  C: 'x32010',
  Em: '022000',
  D: 'xx0232',
  Am: 'x02210',
  Bm: 'x24432',
}
const TUNE_A = ['G', 'G', 'C', 'G', 'Em', 'C', 'D', 'D', 'G', 'G', 'C', 'G', 'Am', 'D', 'G', 'G']
const TUNE_B = ['Em', 'Bm', 'C', 'G', 'Em', 'Bm', 'C', 'D', 'G', 'D', 'Em', 'C', 'G', 'D', 'G', 'G']

const gtr = (text: string) => line(GUITAR, text, { shapes: SHAPES, quarters: 3 })
const flute = (text: string) => line(GUITAR, text, { quarters: 3 })
const fiddle = (text: string) => line(VIOLIN, text, { quarters: 3, position: 0 })
const bass = (text: string) => line(BASS, text, { quarters: 3, position: 0 })

/** The chord's name only where it changes. */
const bars = (chords: string[], play: (i: number) => string) =>
  chords.map((chord, i) => `${i > 0 && chords[i - 1] === chord ? '' : `[${chord}]`} ${play(i)}`).join('|')

/** Thumb on the bass string, fingers up to the thin strings and back; every other bar pinched. */
const picked = (chords: string[]) =>
  bars(chords, (i) => (i % 2 === 0 ? 'e:Rr e:3r e:2r e:1r e:2r e:3r' : 'q:R+1r e:3r e:2r e:1r e:2r'))
/** Bass note, then two strums. */
const waltz = (chords: string[]) =>
  bars(chords, (i) => (i % 2 === 0 ? 'q:R! q:D e:D e:U' : 'q:R! e:D e:U q:D'))

const fluteA = flute(`
  <mf> h:B4 q:D5 | q.:D5 e:C5 q:B4 | h:C5 q:E5 | h.:D5~ |
  q:G5 q.:F#5 e:E5 | q:E5 q:D5 q:C5 | h:A4 q:B4 | h.:A4~ |
  h:B4 q:D5 | q.:D5 e:C5 q:B4 | q:C5 q:D5 q:E5 | h:D5 q:B4 |
  q:C5 q.:B4 e:A4 | q:F#4 q:G4 q:A4 | h.:G4~ | h:= q:-`)
const fluteB = flute(`
  <mf> h:G5 q:F#5 | h:F#5 q:D5 | h:E5 q:D5 | h.:B4~ |
  h:G5 q:A5 | q.:F#5 e:E5 q:D5 | q:E5 q:G5 q:E5 | h.:F#5~ |
  q:G5 q:D5 q:B4 | q:A4 q:D5 q:F#5 | h:G5 q:E5 | q:E5 q:D5 q:C5 |
  h:B4 q:D5 | q.:C5 e:B4 q:A4 | h.:G4~ | h:= q:-`)
/** Sixths and thirds below the flute. */
const fiddleA = fiddle(`
  <mp> h:G4/ q:B4 | q.:B4 e:A4 q:G4 | h:E4 q:G4 | h.:B4~ |
  q:B4 q.:A4 e:G4 | q:G4 q:F#4 q:E4 | h:F#4 q:G4 | h.:F#4~ |
  h:G4/ q:B4 | q.:B4 e:A4 q:G4 | q:E4 q:F#4 q:G4 | h:B4 q:G4 |
  q:E4 q.:G4 e:F#4 | q:D4 q:E4 q:F#4 | h.:B3~ | h:= q:-`)
/** The second tune with grace notes, an octave lower where it climbs. */
const fiddleB = fiddle(`
  <mf> h:B4/ q:A4 | h:F#4 q:B4 | h:G4 q:E4 | h.:G4~ |
  h:B4/ q:D5 | q.:D5 e:C#5 q:B4 | q:C5 q:E5 q:C5 | h.:D5~ |
  q:B4/ q:G4 q:D4 | q:F#4 q:A4 q:D5 | h:B4 q:G4 | q:G4 q:F#4 q:E4 |
  h:G4 q:B4 | q.:A4 e:G4 q:F#4 | h.:D4~ | h:= q:-`)
const fiddleDrone = fiddle(`
  <p> h.:G4< | h.:= | h.:E4 | h.:D4 | h.:E4 | h.:G4 | h.:F#4 | h.:= |
  h.:G4 | h.:= | h.:E4 | h.:D4 | h.:E4 | h.:D4 | h.:B3 | h.:=`)

/** Root, then the fifth in every second bar; walking where the chords turn. */
const bassA = `
  h:G1 q:D2 | h:G1 q:B1 | h:C2 q:E2 | h:G1 q:F#1 | h:E1 q:B1 | h:C2 q:G1 | h:D2 q:A1 | q:D2 q:C2 q:A1 |
  h:G1 q:D2 | h:G1 q:B1 | h:C2 q:E2 | h:G1 q:G#1 | h:A1 q:C2 | h:D2 q:F#1 | h:G1 q:D2 | q:G1 q:D2 q:B1`
const bassB = `
  h:E1 q:B1 | h:B1 q:F#1 | h:C2 q:E2 | h:G1 q:B1 | h:E1 q:B1 | h:B1 q:F#1 | h:C2 q:C#2 | q:D2 q:C2 q:A1 |
  h:G1 q:D2 | h:D2 q:F#1 | h:E1 q:B1 | h:C2 q:G1 | h:G1 q:B1 | h:D2 q:F#1 | h:G1 q:D2 | h:G1 q:-`

const waltzDrum = (more: DrumGrid = {}) =>
  drumBar({ kick: 'x... .... ....', tambourine: '.... x... x...', ...more }, { quarters: 3, dynamic: 'mp' })
const lilt = () => waltzDrum({ tambourine: '.... x... x.x.', kick: 'x... .... ..x.' })
const turn = () =>
  drumBar({ kick: 'x... .... ....', floor: '.... x.x. xxx.' }, { quarters: 3, dynamic: 'mp' })
const phrase = () => [waltzDrum(), lilt(), waltzDrum(), lilt(), waltzDrum(), lilt(), waltzDrum(), turn()]

const INTRO = ['G', 'C', 'G', 'D', 'Em', 'C', 'D', 'D']

type Part = 'guitar' | 'flute' | 'fiddle' | 'bass' | 'percussion'

const TRACKS: Record<Part, PartTrack> = {
  guitar: {
    name: 'Acoustic Guitar',
    strings: GUITAR,
    program: 25,
    color: COLORS.green,
    mix: { volume: 96, balance: 46, reverb: 16 },
  },
  flute: {
    name: 'Flute',
    strings: GUITAR,
    program: 73,
    color: COLORS.orange,
    mix: { volume: 52, balance: 74, reverb: 38 },
  },
  fiddle: {
    name: 'Fiddle',
    strings: VIOLIN,
    program: 110,
    color: COLORS.red,
    mix: { volume: 84, balance: 92, reverb: 34 },
  },
  bass: {
    name: 'Upright Bass',
    strings: BASS,
    program: 32,
    color: COLORS.blue,
    mix: { volume: 90, balance: 60, reverb: 8 },
  },
  percussion: {
    name: 'Percussion',
    strings: DRUM_STRINGS,
    program: 0,
    drums: true,
    color: COLORS.grey,
    mix: { volume: 72, balance: 63, reverb: 20 },
  },
}

const SECTIONS: Section<Part>[] = [
  {
    marker: 'Intro',
    bars: 8,
    bpm: 126,
    quarters: 3,
    parts: { guitar: gtr(`<mp> {fingerpicked} ${picked(INTRO)}`) },
  },
  {
    marker: 'Tune A',
    bars: 16,
    quarters: 3,
    repeat: true,
    parts: {
      guitar: gtr(`<mp> ${picked(TUNE_A)}`),
      flute: fluteA,
      fiddle: fiddleDrone,
      bass: bass(`<mp> ${bassA}`),
    },
  },
  {
    marker: 'Tune B',
    bars: 16,
    quarters: 3,
    parts: {
      guitar: gtr(`<mf> {bass note and strum} ${waltz(TUNE_B)}`),
      flute: fluteB,
      bass: bass(bassB),
      percussion: times(2, phrase()),
    },
  },
  {
    marker: 'Tune A, in harmony',
    bars: 16,
    quarters: 3,
    parts: {
      guitar: gtr(`<mf> ${picked(TUNE_A)}`),
      flute: fluteA,
      fiddle: fiddleA,
      bass: bass(bassA),
      percussion: times(2, phrase()),
    },
  },
  {
    marker: 'Tune B, in harmony',
    bars: 16,
    quarters: 3,
    parts: {
      guitar: gtr(`<f> ${waltz(TUNE_B)}`),
      flute: fluteB,
      fiddle: fiddleB,
      bass: bass(bassB),
      percussion: times(2, phrase()),
    },
  },
  {
    marker: 'Outro',
    bars: 8,
    bpm: 112,
    quarters: 3,
    parts: {
      guitar: gtr(`<mp> ${picked(['C', 'D', 'G', 'Em', 'C', 'D'])} | {slow strum} [G] h.:Dr | h.:-`),
      flute: flute(
        `<mp> q:E5 q:D5 q:C5 | q:A4 q:B4 q:C5 | h:B4 q:D5 | h.:G4/2~ | q:C5 q:D5 q:E5 | q:F#5 q:E5 q:D5 | h.:G5~ | h:= q:-`,
      ),
      fiddle: fiddle(`<p> h.:G4 | h.:F#4 | h.:G4 | h.:B3 | h.:E4 | h:F#4 q:A4 | h.:B4~ | h:= q:-`),
      bass: bass(`<mp> h.:C2 | h.:D2 | h.:G1 | h.:E1 | h.:C2 | h:D2 q:F#1 | h.:G1r | h.:-`),
    },
  },
]

export function buildFolk(): Arrangement {
  return arrange<Part>(
    { title: 'Willow Ferry', subtitle: 'Folk waltz in G' },
    { fifths: 1 },
    TRACKS,
    SECTIONS,
  )
}
