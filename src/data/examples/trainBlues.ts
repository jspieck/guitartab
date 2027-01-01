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
 * "Last Train Blues": a fast shuffle in E, 144 BPM, written for SereneTab. The train pulls out
 * (the tempo climbs in steps), a harmonica blows the whistle, and the drums never leave the
 * rails until the brakes at the end.
 *
 *   | E7 | E7 | E7 | E7 | A7 | A7 | E7 | E7 | B7 | A7 | E7 | B7 |
 */

const CHORDS = ['E7', 'E7', 'E7', 'E7', 'A7', 'A7', 'E7', 'E7', 'B7', 'A7', 'E7', 'B7']
const SHAPES = { E7: '020100', A7: 'x02020', B7: 'x21202' }

const gtr = (text: string) => line(GUITAR, text, { shapes: SHAPES, position: 1, swing: true })
const lead = (text: string, position = 9) => line(GUITAR, text, { position, swing: true })
const harp = (text: string) => line(GUITAR, text, { position: 10, swing: true })
const bass = (text: string) => line(BASS, text, { position: 1, swing: true })

/** Root and fifth, root and sixth: the wheels. */
const BOOGIE: Record<string, [string, string]> = {
  E7: ['E2+B2', 'E2+C#3'],
  A7: ['A2+E3', 'A2+F#3'],
  B7: ['B2+F#3', 'B2+G#3'],
}
const boogie = (chords: string[]) =>
  each(chords, (chord) => {
    const [fifth, sixth] = BOOGIE[chord]
    return `e:${fifth}! e:${fifth} e:${sixth}! e:${fifth} e:${fifth}! e:${fifth} e:${sixth}! e:${fifth}`
  })
/** One chord, then room for the others. */
const stop = (chord: string) => `[${chord}] q:C!. q:- h:-`

const WALK: Record<string, [string, string]> = {
  E7: ['q:E1 q:G#1 q:B1 q:C#2', 'q:D2 q:C#2 q:B1 q:G#1'],
  A7: ['q:A1 q:C#2 q:E2 q:F#2', 'q:G2 q:F#2 q:E2 q:C#2'],
  B7: ['q:B1 q:D#2 q:F#2 q:B1', 'q:B1 q:D#2 q:F#2 q:B1'],
}
/** Up in one bar, down in the next. */
const walk = (chords: string[]) => each(chords, (chord, i) => WALK[chord][i % 2])

/** The head: one figure that stumbles up, its answer, and a climb over the B7. */
const HEAD_END = `
  q:F#5 e:D#5 e:F#5 q:A5! e:F#5 e:D#5 | q:E5 e:C#5 e:E5 q:G5! e:E5 e:C#5 |
  e:B4 e:D5 e:E5 e:G5 q:E5 e:D5 e:B4 | q:E4! q:- e:B4 e:A4 q:F#4`
const HEAD_MIDDLE = `
  q:E4! e:- e:G4 e:A4 e:C#5 q:E5 | q.:C#5 e:A4 h:G4~ | q:E4! e:- e:G4h e:G#4 e:B4 q:D5 | q.:B4 e:G4 h:E4~`
const HEAD = `
  q:E4! e:- e:G4h e:G#4 e:B4 q:D5 | q.:B4 e:G4 h:E4~ |
  q:E4! e:- e:G4h e:G#4 e:B4 q:D5 | e:B4 e:D5 e:E5 e:D5 h:B4~ | ${HEAD_MIDDLE} | @12 ${HEAD_END}`

/** Two long blasts and a short one. */
const WHISTLE = 'q.:G4+B4 e:G4+B4 h:G#4+B4~'
/** The harmonica blows where the guitar holds its note. */
const WHISTLES = `
  w:- | h:- e:- e:G4+B4 q:G#4+B4~ | w:- | h:- e:- e:B4+D5 q:B4+D5~ |
  w:- | h:- e:- e:C#5+E5 q:C#5+E5~ | w:- | h:- e:- e:G4+B4 q:G#4+B4~ |
  h:- h:D#5~ | h:- h:C#5~ | h:- h:B4~ | h:- h:A4~`

const SOLO = `
  @12 {solo} e:- e:D5 e:E5 e:G5^ q:G5 e:E5 e:D5 | e3:E5 e3:D5 e3:B4 q:D5 q:B4~ q:- |
  e:- e:D5 e:E5 e:G5^ q:G5 e:A5 e:G5 | e:E5 e:D5 e:B4 e:D5 h:E5~ |
  e3:A5 e3:G5 e3:E5 e3:A5 e3:G5 e3:E5 q:A5! e:G5 e:E5 | q:C#5 e:E5 e:G5 h:E5~ |
  e:- e:G4h e:G#4 e:B4 e:D5 e:B4 e:E5 e:D5 | q:G5^~ q:E5 h:B4~ |
  e3:F#5 e3:D#5 e3:B4 e3:F#5 e3:D#5 e3:B4 e3:F#5 e3:D#5 e3:B4 q:A5! |
  e3:E5 e3:C#5 e3:A4 e3:E5 e3:C#5 e3:A4 e3:E5 e3:C#5 e3:A4 q:G5! |
  e:E5 e:G5 e:E5 e:D5 e:B4 e:D5 e:B4 e:G4 | q:G#4 e:B4 e:E5 h:D#5~`

/** In and out through the same two holes: the engine. */
const CHUG = 'e:E4+G#4! e:D4+F#4. e:E4+G#4! e:D4+F#4. e:E4+G#4! e:D4+F#4. e:E4+G#4! e:D4+F#4.'
const HARP_SOLO = `
  {harmonica} q:B4/~ q:B4 e:D5 e:B4 q:G4 | h:B4~ e:- e:G4 e:B4 e:D5 | ${CHUG} | ${WHISTLE} |
  q:E5/~ q:E5 e:G5 e:E5 q:C#5 | h:E5~ e:- e:C#5 e:E5 e:C#5 | ${CHUG} | h:B4~ q:D5 q:B4 |
  q:F#5~ e:D#5 e:B4 q:A4 q:F#4 | q:E5~ e:C#5 e:A4 q:G4 q:E4 | e:G4 e:G#4 e:B4 e:D5 q:E5 q:D5 | q:B4 e:G4 e:E4 h:F#4~`

const STOP_LEAD = `
  q:- e:G4h e:G#4 e:B4 e:D5 q:E5~ | w:- | q:- e:E5 e:D5 e:B4 e:G4 q:E4~ | q:- e:G4h e:G#4 e:B4 e:D5 e:E5 e:F#5/1 |
  ${HEAD_MIDDLE} | @12 ${HEAD_END}`
const STOP_HARP = `
  w:- | q:- e:B4 e:D5 e:B4 e:G4 q:E4~ | w:- | h:- h:B4+D5~ |
  w:- | h:- e:- e:C#5+E5 q:C#5+E5~ | w:- | h:- e:- e:G4+B4 q:G#4+B4~ |
  h:- h:D#5~ | h:- h:C#5~ | h:- h:B4~ | h:- h:A4~`

/** The head a third or a fourth lower, for the last time around. */
const HEAD_BELOW = `
  q:B3! e:- e:D4 e:E4 e:G#4 q:B4 | q.:G#4 e:E4 h:B3~ | q:B3! e:- e:D4 e:E4 e:G#4 q:B4 | e:G#4 e:B4 e:B4 e:B4 h:G#4~ |
  q:C#4! e:- e:E4 e:E4 e:A4 q:C#5 | q.:A4 e:E4 h:E4~ | q:B3! e:- e:D4 e:E4 e:G#4 q:B4 | q.:G#4 e:E4 h:B3~ |
  q:D#5 e:B4 e:D#5 q:F#5! e:D#5 e:B4 | q:C#5 e:A4 e:C#5 q:E5! e:C#5 e:A4 |
  e:G#4 e:B4 e:B4 e:D5 q:B4 e:B4 e:G#4 | q:B3! q:- e:F#4 e:F#4 q:D#4`

/** Brushed sixteenths bent into triplets, as the train goes over the joints. */
const rails = (more: DrumGrid = {}, dynamic = 'mf') =>
  drumBar(
    { snare: 'o.o X.o o.o X.o', kick: 'x.. ... x.. ...', pedal: '... x.. ... x..', ...more },
    { steps: 3, dynamic },
  )
const turn = (dynamic = 'f') => rails({ snare: 'o.o X.o XxX XXX' }, dynamic)
const ride = () => rails({ ride: 'x.x x.x x.x x.x', snare: '..o X.. ..o X..', kick: 'x.. ..x x.. ...' }, 'f')
const hit = () => drumBar({ crash: 'X.. ... ... ...', kick: 'x.. ... ... ...' }, { steps: 3, dynamic: 'f' })
const chorusOf = (bar: () => ReturnType<typeof rails>) => [
  ...times(3, [bar()]),
  turn(),
  ...times(7, [bar()]),
  turn(),
]

type Part = 'rhythm' | 'lead' | 'harp' | 'bass' | 'drums'

const TRACKS: Record<Part, PartTrack> = {
  rhythm: part('Rhythm Guitar', GUITAR, 27, 'green', [84, 32, 12]),
  lead: part('Lead Guitar', GUITAR, 29, 'red', [108, 74, 24]),
  harp: part('Harmonica', GUITAR, 22, 'purple', [114, 52, 34]),
  bass: part('Bass', BASS, 33, 'blue', [92, 62, 4]),
  drums: drumPart(72, 14),
}

/** Two bars of the engine at one speed. */
const gathering = (bpm: number, whistle: boolean): Section<Part> => ({
  marker: 'Pulling out',
  bars: 2,
  bpm,
  parts: {
    rhythm: gtr(`<mf> ${boogie(['E7', 'E7'])}`),
    harp: harp(whistle ? `<mf> w:- | ${WHISTLE}` : `<mp> ${CHUG} | ${CHUG}`),
    bass: bass('<mf> q:E1 q:- q:E1 q:- | q:E1 q:- q:E1 q:G#1'),
    drums: [rails({}, 'mp'), rails({}, 'mp')],
  },
})

const SECTIONS: Section<Part>[] = [
  {
    marker: 'The whistle',
    bars: 2,
    bpm: 84,
    parts: { harp: harp(`<mf> ${WHISTLE} | q.:G4+B4 e:G4+B4 h:G#4+B4~`), drums: silent(2) },
  },
  gathering(84, false),
  gathering(108, true),
  gathering(128, false),
  {
    marker: 'The tune',
    bars: 12,
    bpm: 144,
    parts: {
      rhythm: gtr(`<mf> ${boogie(CHORDS)}`),
      lead: lead(`<f> ${HEAD}`),
      bass: bass(`<mf> ${walk(CHORDS)}`),
      drums: chorusOf(() => rails()),
    },
  },
  {
    marker: 'The tune',
    bars: 12,
    parts: {
      rhythm: gtr(`<mf> ${boogie(CHORDS)}`),
      lead: lead(`<f> ${HEAD}`),
      harp: harp(`<mf> ${WHISTLES}`),
      bass: bass(`<f> ${walk(CHORDS)}`),
      drums: chorusOf(() => rails()),
    },
  },
  {
    marker: 'Harmonica solo',
    bars: 12,
    parts: {
      rhythm: gtr(`<mp> ${boogie(CHORDS)}`),
      harp: harp(`<f> ${HARP_SOLO}`),
      bass: bass(`<mf> ${walk(CHORDS)}`),
      drums: chorusOf(() => rails()),
    },
  },
  {
    marker: 'Stop time',
    bars: 12,
    parts: {
      rhythm: gtr(`<f> ${times(4, [stop('E7')]).join('|')} | ${boogie(CHORDS.slice(4))}`),
      lead: lead(`<f> ${STOP_LEAD}`),
      harp: harp(`<f> ${STOP_HARP}`),
      bass: bass(`<f> ${times(4, ['q:E1!. q:- h:-']).join('|')} | ${walk(CHORDS.slice(4))}`),
      drums: [hit(), hit(), hit(), turn(), ...times(7, [rails()]), turn()],
    },
  },
  {
    marker: 'Guitar solo',
    bars: 12,
    parts: {
      rhythm: gtr(`<mf> ${boogie(CHORDS)}`),
      lead: lead(`<f> ${SOLO}`),
      bass: bass(`<f> ${walk(CHORDS)}`),
      drums: chorusOf(ride),
    },
  },
  {
    marker: 'The tune in two parts',
    bars: 12,
    parts: {
      rhythm: gtr(`<mf> ${boogie(CHORDS)}`),
      lead: lead(`<f> ${HEAD}`),
      harp: harp(`<f> ${HEAD_BELOW}`),
      bass: bass(`<f> ${walk(CHORDS)}`),
      drums: chorusOf(ride),
    },
  },
  {
    marker: 'Brakes',
    bars: 2,
    bpm: 116,
    parts: {
      rhythm: gtr(`<mf> ${boogie(['E7', 'E7'])}`),
      lead: lead('<f> q:E4! e:- e:G4h e:G#4 e:B4 q:D5 | q.:B4 e:G4 h:E4~'),
      bass: bass(`<mf> ${walk(['E7', 'E7'])}`),
      drums: [rails(), rails()],
    },
  },
  {
    marker: 'Brakes',
    bars: 3,
    bpm: 84,
    parts: {
      rhythm: gtr('<mf> [E7] q:C!. q:- [B7] q:C!. q:- | [E7] w:Dr | w:-'),
      lead: lead('<f> e:B4 e:D5 e:E5 e:D5 e:B4 e:A4 q:F#4 | w:E4~ | w:-'),
      harp: harp('<mf> w:- | q.:G#4+B4 e:G#4+B4 h:G#4+B4~ | <p> w:G#4+B4~'),
      bass: bass('<f> q:E1 q:G#1 q:B1 q:B1 | w:E1 | w:-'),
      drums: [turn('mf'), lastHit('mf'), ...silent(1)],
    },
  },
]

export function buildTrainBlues(): Arrangement {
  return arrange<Part>(
    { title: 'Last Train Blues', subtitle: 'Shuffle in E' },
    { fifths: 4 },
    TRACKS,
    SECTIONS,
  )
}
