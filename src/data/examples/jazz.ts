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
 * "Blue Hour Corner": medium swing in F, 138 BPM, a 32-bar AABA tune written for SereneTab.
 * Guitar plays the A parts, tenor sax the bridge; then the sax solos over two A parts, the
 * guitar over the bridge, and both take the last A home.
 *
 *   A   | Gm7 | C7 | Fmaj7 | Dm7 | Gm7 | C7 | Fmaj7 | Am7 D7 |   (2nd time | Fmaj7 | F7 |)
 *   B   | Bbmaj7 | Bbm7 Eb7 | Fmaj7 | D7 | G7 | G7 | Gm7 | C7 |
 *
 * Lines are written in even eighths here; `swing` turns them into the triplets one reads in the
 * tab.
 */

const SHAPES = {
  Gm7: '3x333x',
  C7: '8x898x',
  Fmaj7: '1x221x',
  Dm7: 'x5756x',
  Am7: '5x555x',
  D7: 'x5453x',
  F7: '1x121x',
  Bbmaj7: '6x776x',
  Bbm7: '6x666x',
  Eb7: 'x6564x',
  G7: '3x343x',
}

const gtr = (text: string, position = 5) => line(GUITAR, text, { position, shapes: SHAPES, swing: true })
const sax = (text: string) => line(GUITAR, text, { swing: true })
const piano = (text: string) => line(GUITAR, text, { swing: true })
const bass = (text: string) => line(BASS, text, { position: 0, swing: true })

/**
 * The tune: one falling figure, answered a step lower, then a climb to the E over C7 and home to F.
 */
const TUNE = `
  [Gm7] q.:D5 e:Bb4 q:G4 e:A4 e:Bb4 | [C7] q.:C5 e:A4 h:E4~ |
  [Fmaj7] q.:C5 e:A4 q:F4 e:G4 e:A4 | [Dm7] q.:A4 e:F4 h:D4~ |
  [Gm7] e:D4 e:F4 e:A4 e:C5 q:Bb4 e:A4 e:Bb4 | [C7] @8 q.:E5 e:D5 q:Bb4 q:G4 @5 |`
const HOME = '[Fmaj7] q:A4 e:G4 e:E4 h:F4~'
const A1 = `${TUNE} [Fmaj7] h:A4~ e:- e:C5 e:A4 e:G4 | [Am7] q.:G4 e:E4 [D7] q:F#4 q:A4`
const A2 = `${TUNE} ${HOME} | [F7] h:- e:- e:F4 e:A4 e:C5`
const A3 = `${TUNE} ${HOME} | [D7] h:- e:- e:F#4 e:A4 e:C5`

/** The sax joins the last A in unison. */
const saxUnison = `<mf> ${`${TUNE} ${HOME}`.replace(/\[\w+\]|@\d/g, '')} | w:-`
/** One long note that sinks by half steps under the same figure, then climbs back to the tune. */
const saxBridge = `
  <mf> h.:D5~ e:C5 e:Bb4 | h.:Db5~ e:C5 e:Bb4 | h.:C5~ e:A4 e:C5 | q:Eb5 e:D5 e:C5 h:A4~ |
  q.:B4 e:D5 q:F5 q:D5 | q.:E5 e:D5 h:B4~ | q:Bb4 e:D5 e:F5 q.:A5 e:G5 | h:G5~ q:E5 q:C5`
/** Starts from the tune's figure, then a short riff that moves up with the chords to the top. */
const saxSolo = `
  <f> {sax solo} q.:D5 e:Bb4 q:G4 q:- | e:- e:E4 e:G4 e:Bb4 q:D5 e:C5 e:Bb4 |
  q.:C5 e:A4 q:F4 q:- | e:- e:D4 e:F4 e:A4 q:C5 e:A4 e:F4 |
  e:G4 e:Bb4 e:D5 e:F5 q.:A5 e:G5 | e:F5 e:E5 e:D5 e:C5 e:Bb4 e:A4 e:G4 e:E4 |
  q:F4 e:A4 e:C5 q.:E5~ e:C5 | e:G5 e:E5 e:C5 e:A4 e:F#4 e:A4 e:C5 e:Eb5 |
  q:D5! q:D5. e:Bb4 e:D5 q:F5 | q:E5! q:E5. e:C5 e:E5 q:G5 |
  q:F5! q:F5. e:C5 e:F5 q:A5 | h:A5~ e:F5 e:D5 e:C5 e:A4 |
  e:Bb4 e:D5 e:F5 e:D5 q:Bb5 e:A5 e:G5 | q.:Bb5 e:G5 e:E5 e:Db5 e:Bb4 e:G4 |
  q:A4 e:C5 e:A4 h:F4~ | h:= h:-`
/** One shape bent to each chord, a run over D7, and octaves back to the tune. */
const guitarSolo = `
  <f> {guitar solo} [Bbmaj7] e:F4 e:A4 e:D5 e:C5 h:D5~ |
  [Bbm7] e:F4 e:Ab4 e:Db5 e:C5 [Eb7] q:Db5 e:Bb4 e:G4 |
  [Fmaj7] e:E4 e:G4 e:C5 e:A4 h:C5~ | @8 [D7] e:F#4 e:A4 e:C5 e:Eb5 e:D5 e:C5 e:A4 e:F#4 |
  [G7] e:G4 e:B4 e:D5 e:F5 q:E5 e:D5 e:B4 | [G7] q:D5 e:B4 e:G4 h:A4~ |
  @7 {octaves} [Gm7] q:Bb3+Bb4 e:D4+D5 e:F4+F5/1 q:D4+D5 q:Bb3+Bb4 | [C7] q:C4+C5/2 q:Bb3+Bb4 h:G3+G4~`

/** Four to the bar, short: the guitar behind a solo. */
const four = (chord: string) => `[${chord}] q:C. q:C!. q:C. q:C!.`
const A_CHORDS = ['Gm7', 'C7', 'Fmaj7', 'Dm7', 'Gm7', 'C7', 'Fmaj7']
const comping = (last: string) => `${A_CHORDS.map(four).join('|')} | ${last}`

/** Small piano voicings without the root, close to each other. */
const V: Record<string, string> = {
  Gm7: 'F3+Bb3+D4',
  C7: 'E3+Bb3+D4',
  Fmaj7: 'D3+A3+C4',
  Dm7: 'F3+A3+C4',
  Am7: 'G3+C4+E4',
  D7: 'F#3+C4+E4',
  F7: 'Eb3+A3+C4',
  Bbmaj7: 'F3+A3+D4',
  Bbm7: 'F3+Ab3+Db4',
  Eb7: 'G3+Db4+F4',
  G7: 'F3+B3+E4',
}
const RHYTHMS = [
  (chord: string) => `q.:${V[chord]} e:${V[chord]}. h:-`,
  (chord: string) => `e:- q.:${V[chord]} h:-`,
  (chord: string) => `q:- e:- e:${V[chord]} h:${V[chord]}`,
  (chord: string) => `h:- e:- q.:${V[chord]}`,
]
const comp = (chords: string[]) =>
  chords
    .map((chord, i) => {
      const [first, second] = chord.split(' ')
      return second ? `q.:${V[first]} e:${V[first]}. h:${V[second]}` : RHYTHMS[(i * 3) % 4](first)
    })
    .join('|')
const A_COMP_1 = comp([...A_CHORDS, 'Am7 D7'])
const A_COMP_2 = comp([...A_CHORDS, 'F7'])
const B_COMP = comp(['Bbmaj7', 'Bbm7 Eb7', 'Fmaj7', 'D7', 'G7', 'G7', 'Gm7', 'C7'])

const WALK_LOW = `
  q:G1 q:A1 q:Bb1 q:B1 | q:C2 q:E2 q:G2 q:E2 | q:F1 q:A1 q:C2 q:C#2 | q:D2 q:C2 q:A1 q:Ab1 |
  q:G1 q:Bb1 q:D2 q:Db2 | q:C2 q:Bb1 q:G1 q:E1 |`
const WALK_HIGH = `
  q:G2 q:F2 q:D2 q:B1 | q:C2 q:D2 q:E2 q:G2 | q:F2 q:E2 q:C2 q:A1 | q:D2 q:F2 q:A2 q:Ab2 |
  q:G2 q:D2 q:Bb1 q:Db2 | q:C2 e:G1 e:G1x q:Bb1 q:E1 |`
const WALK_A1 = `${WALK_LOW} q:F1 q:G1 q:A1 q:C2 | q:A1 q:C2 q:D2 q:F#1`
const WALK_A2 = `${WALK_HIGH} q:F1 q:A1 q:C2 q:A1 | q:F2 q:Eb2 q:C2 q:A1`
const WALK_B = `
  q:Bb1 q:D2 q:F2 q:D2 | q:Bb1 q:Db2 q:Eb2 q:E2 | q:F2 q:C2 q:A1 q:C#2 | q:D2 q:F#2 q:A2 q:Ab2 |
  q:G2 q:F2 q:D2 q:B1 | q:G1 q:B1 q:D2 q:F#1 | q:G1 q:Bb1 q:D2 q:Db2 | q:C2 q:E2 q:G2 q:F#2`
const WALK_A3 = `${WALK_LOW} q:F1 q:A1 q:C2 q:C#2 | q:D2 q:C2 q:A1 q:F#1`

const swing = (more: DrumGrid = {}, dynamic = 'mp') =>
  drumBar(
    { ride: 'x.. x.x x.. x.x', pedal: '... x.. ... x..', kick: 'o.. o.. o.. o..', ...more },
    { steps: 3, dynamic },
  )
const chat = (dynamic = 'mp') => swing({ snare: '..o ... ... ..o' }, dynamic)
const drop = (dynamic = 'mp') => swing({ snare: '... ..o ..x ...', kick: 'o.. o.. o.. o.x' }, dynamic)
const fill = (dynamic = 'mf') =>
  drumBar(
    {
      ride: 'x.. x.x ... ...',
      pedal: '... x.. ... x..',
      snare: '... ... x.o xo.',
      tomHigh: '... ... .x. ...',
      floor: '... ... ... ..X',
      kick: 'o.. o.. o.. o..',
    },
    { steps: 3, dynamic },
  )
const eight = (dynamic = 'mp') => [
  swing({}, dynamic),
  chat(dynamic),
  swing({}, dynamic),
  drop(dynamic),
  swing({}, dynamic),
  chat(dynamic),
  drop(dynamic),
  fill(dynamic),
]

type Part = 'guitar' | 'sax' | 'piano' | 'bass' | 'drums'

const vamp = 'h:F3+Bb3+D4 h:E3+Bb3+D4 | h:G3+C4+E4 h:F#3+C4+E4'

const TRACKS: Record<Part, PartTrack> = {
  guitar: {
    name: 'Jazz Guitar',
    strings: GUITAR,
    program: 26,
    color: COLORS.green,
    mix: { volume: 120, balance: 48, reverb: 20 },
  },
  sax: {
    name: 'Tenor Sax',
    strings: GUITAR,
    program: 66,
    color: COLORS.orange,
    mix: { volume: 102, balance: 76, reverb: 28 },
  },
  piano: {
    name: 'Piano',
    strings: GUITAR,
    program: 0,
    color: COLORS.purple,
    mix: { volume: 72, balance: 96, reverb: 20 },
  },
  bass: {
    name: 'Double Bass',
    strings: BASS,
    program: 32,
    color: COLORS.blue,
    mix: { volume: 78, balance: 60, reverb: 8 },
  },
  drums: {
    name: 'Drums',
    strings: DRUM_STRINGS,
    program: 0,
    drums: true,
    color: COLORS.grey,
    mix: { volume: 88, balance: 63, reverb: 18 },
  },
}

const SECTIONS: Section<Part>[] = [
  {
    marker: 'Intro',
    bars: 4,
    bpm: 138,
    parts: {
      piano: piano(`<mp> ${vamp} | h:F3+Bb3+D4 h:E3+Bb3+D4 | q.:E3+A3+C4 e:F#3+C4+E4. h:-`),
      bass: bass(
        '<mp> q:G1 q:D2 q:C2 q:Bb1 | q:A1 q:E2 q:D2 q:Ab1 | q:G1 q:D2 q:C2 q:E1 | q:F1 q:A1 q:D2 q:F#1',
      ),
      drums: [swing(), swing(), chat(), fill('mp')],
    },
  },
  {
    marker: 'A',
    bars: 16,
    parts: {
      guitar: gtr(`<mf> {swing eighths} ${A1} | ${A2}`),
      piano: piano(`<mp> ${A_COMP_1} | ${A_COMP_2}`),
      bass: bass(`<mf> ${WALK_A1} | ${WALK_A2}`),
      drums: [...eight(), ...eight()],
    },
  },
  {
    marker: 'B',
    bars: 8,
    parts: {
      sax: sax(saxBridge),
      guitar: gtr(
        `<mp> ${four('Bbmaj7')} | [Bbm7] q:C. q:C!. [Eb7] q:C. q:C!. | ${['Fmaj7', 'D7', 'G7', 'G7', 'Gm7', 'C7'].map(four).join('|')}`,
      ),
      piano: piano(`<p> ${B_COMP}`),
      bass: bass(`<mf> ${WALK_B}`),
      drums: eight(),
    },
  },
  {
    marker: 'A',
    bars: 8,
    parts: {
      guitar: gtr(`<mf> ${A3}`),
      piano: piano(`<mp> ${comp([...A_CHORDS, 'D7'])}`),
      bass: bass(`<mf> ${WALK_A3}`),
      drums: eight(),
    },
  },
  {
    marker: 'Solos',
    bars: 24,
    parts: {
      sax: [...sax(saxSolo), ...times(8, sax('w:-'))],
      guitar: [
        ...gtr(`<mp> ${comping('[Am7] q:C. q:C!. [D7] q:C. q:C!.')} | ${comping(four('F7'))}`),
        ...gtr(guitarSolo),
      ],
      piano: piano(`<mp> ${A_COMP_1} | ${A_COMP_2} | ${B_COMP}`),
      bass: bass(`<f> ${WALK_A1} | ${WALK_A2} | ${WALK_B}`),
      drums: [...eight('mf'), ...eight('mf'), ...eight('mp')],
    },
  },
  {
    marker: 'A, together',
    bars: 8,
    parts: {
      guitar: gtr(`<f> ${A3}`),
      sax: sax(saxUnison),
      piano: piano(`<mf> ${comp([...A_CHORDS, 'D7'])}`),
      bass: bass(`<f> ${WALK_A3}`),
      drums: eight('mf'),
    },
  },
  {
    marker: 'Ending',
    bars: 6,
    parts: {
      guitar: gtr(`<mf> [Gm7] q.:D5 e:Bb4 [C7] q:G4 e:A4 e:Bb4 | @8 [Am7] q.:E5 e:C5 [D7] q:A4 e:F#4 e:A4 |
      @5 [Gm7] q.:D5 e:Bb4 [C7] q:G4 q:E4 | <mp> [Fmaj7] q:A4 e:G4 e:E4 h:F4~ | w:- | {let it ring} [Fmaj7] w:Cr`),
      sax: sax(`<mp> w:- | w:- | w:- | q:- e:C5 e:D5 e:E5 e:G5 q:A5~ | h:E5~ h:- | w:C5~`),
      piano: piano(
        `<mp> ${vamp} | h:F3+Bb3+D4 h:E3+Bb3+D4 | q.:E3+A3+C4 e:E3+A3+C4. h:- | h:- e:- q.:Eb3+Bb3+Db4 | w:E3+A3+D4`,
      ),
      bass: bass(
        '<mf> q:G1 q:D2 q:C2 q:Bb1 | q:A1 q:E2 q:D2 q:Ab1 | q:G1 q:D2 q:C2 q:E1 | q:F1 q:G1 q:A1 q:C2 | q:F2 q:C2 h:F#1 | w:F1r',
      ),
      drums: [
        swing(),
        chat(),
        swing(),
        drop(),
        drumBar({ ride: 'x.. x.x x.. ..x', pedal: '... x.. ... x..' }, { steps: 3, dynamic: 'mp' }),
        drumBar({ ride: 'x.. ... ... ...', kick: 'x.. ... ... ...' }, { steps: 3, dynamic: 'mp' }),
      ],
    },
  },
]

export function buildJazz(): Arrangement {
  return arrange<Part>(
    { title: 'Blue Hour Corner', subtitle: 'Medium swing in F' },
    { fifths: -1 },
    TRACKS,
    SECTIONS,
  )
}
