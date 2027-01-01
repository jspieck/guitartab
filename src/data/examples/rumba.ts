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
import { bassNotes, drumPart, each, part } from './parts'

/**
 * "Orange Tree Courtyard": a Spanish rumba in A minor, 112 BPM, written for SereneTab. Nylon
 * guitars: one strums with slaps on two and four, one plays the tune and fast runs, a third adds
 * the harmony; hand claps and a box drum.
 *
 *   A  | Am | G | F | E | Am | G | F | E |      B  | F | G | C | Am | F | G | E | Am |
 */

const SHAPES = { Am: 'x02210', G: '320003', F: '133211', E: '022100', C: 'x32010' }
const A = ['Am', 'G', 'F', 'E', 'Am', 'G', 'F', 'E']
const B = ['F', 'G', 'C', 'Am', 'F', 'G', 'E', 'Am']

const gtr = (text: string) => line(GUITAR, text, { shapes: SHAPES })
const lead = (text: string) => line(GUITAR, text)
const bass = (text: string) => line(BASS, text)

const rumba = (chords: string[]) =>
  each(chords, (chord) => `[${chord}] e:D! s:U s:D e:X! s:U s:D s:U s:D e:D! e:X! s:D s:U`)
const low = (chords: string[]) =>
  each(chords, (chord) => {
    const { root, fifth, octave } = bassNotes(chord)
    return `q.:${root} e:${fifth} e:- e:${octave} q:${fifth}`
  })

const TUNE_A = `
  q:E4 e:A4 e:B4 q:C5 e:B4 e:A4 | q.:B4 e:A4 h:G4~ | q:A4 e:C5 e:B4 q:A4 e:G4 e:F4 | q.:G#4 e:F4 h:E4~ |
  q:E4 e:A4 e:C5 q:E5 e:D5 e:C5 | q.:D5 e:C5 h:B4~ | s:A4 s:B4 s:C5 s:B4 s:A4 s:G4 s:F4 s:G4 q:A4 q:C5 | h:B4~ q:G#4 q:E4`
const BELOW_A = `
  q:C4 e:E4 e:G4 q:A4 e:G4 e:E4 | q.:G4 e:F4 h:D4 | q:F4 e:A4 e:G4 q:F4 e:E4 e:C4 | q.:E4 e:D4 h:B3 |
  q:C4 e:E4 e:A4 q:C5 e:B4 e:A4 | q.:B4 e:A4 h:G4 | h:F4 q:F4 q:A4 | h:G#4 q:E4 q:B3`
const TUNE_B = `
  q:A4 q:C5 q:F5 e:E5 e:F5 | q.:D5 e:E5 h:D5~ | q:G4 q:C5 q:E5 e:D5 e:E5 | h:C5~ q:B4 q:C5 |
  q:A4 q:C5 q:F5 e:E5 e:F5 | q:G5 e:F5 e:E5 h:D5~ | q:E5 e:F5 e:E5 q:D5 q:B4 | h.:A4~ q:-`
const BELOW_B = `
  q:F4 q:A4 q:C5 e:C5 e:C5 | q.:B4 e:C5 h:B4 | q:E4 q:G4 q:C5 e:B4 e:C5 | h:A4 q:G4 q:A4 |
  q:F4 q:A4 q:C5 e:C5 e:C5 | q:D5 e:D5 e:C5 h:B4 | q:B4 e:D5 e:B4 q:G#4 q:G#4 | h.:E4 q:-`
const SOLO = `
  {fast runs} q:A4 s:A4 s:B4 s:C5 s:D5 q:E5~ s:E5 s:D5 s:C5 s:B4 | q:D5 s:D5 s:C5 s:B4 s:A4 q:G4 e:B4 e:D5 |
  q:C5 s:C5 s:B4 s:A4 s:G4 q:F4 e:A4 e:C5 | s:B4 s:C5 s:B4 s:A4 s:G#4 s:A4 s:G#4 s:F4 h:E4~ |
  e3:A4 e3:C5 e3:E5 e3:A5 e3:E5 e3:C5 e3:A4 e3:C5 e3:E5 q:A5 | e3:G4 e3:B4 e3:D5 e3:G5 e3:D5 e3:B4 e3:G4 e3:B4 e3:D5 q:G5 |
  e3:F4 e3:A4 e3:C5 e3:F5 e3:C5 e3:A4 q:F5 q:E5 | s:E5 s:F5 s:E5 s:D5 s:C5 s:B4 s:A4 s:G#4 h:E4~`

const box = (more: DrumGrid = {}, dynamic = 'mf') =>
  drumBar({ kick: 'x..x .... x... ....', stick: '.... x..x .x.. x...', ...more }, { dynamic })
const claps = (more: DrumGrid = {}) => box({ clap: '..x. ..x. ..x. ..xx', ...more })
const roll = () =>
  box({ kick: 'x..x .... .... ....', stick: '.... x... .... ....', floor: '.... .... xxxx XxXx' })
const phrase = (bar: () => ReturnType<typeof box>) => [...times(7, [bar()]), roll()]

type Part = 'rhythm' | 'lead' | 'second' | 'bass' | 'percussion'

const TRACKS: Record<Part, PartTrack> = {
  rhythm: part('Rhythm Guitar', GUITAR, 24, 'green', [52, 34, 16]),
  lead: part('Lead Guitar', GUITAR, 24, 'red', [127, 72, 28]),
  second: part('Second Guitar', GUITAR, 24, 'orange', [104, 100, 24]),
  bass: part('Bass', BASS, 33, 'blue', [80, 62, 4]),
  percussion: drumPart(72, 18, 'Box Drum and Claps'),
}

const played = (
  marker: string,
  chords: string[],
  drums: Section<Part>['parts']['percussion'],
  more: Partial<Section<Part>['parts']>,
): Section<Part> => ({
  marker,
  bars: 8,
  parts: {
    rhythm: gtr(`<mf> ${rumba(chords)}`),
    bass: bass(`<mf> ${low(chords)}`),
    percussion: drums,
    ...more,
  },
})

const SECTIONS: Section<Part>[] = [
  {
    marker: 'Intro',
    bars: 4,
    bpm: 112,
    parts: {
      rhythm: gtr(`<mf> {rumba strumming} ${rumba(['Am', 'G', 'F', 'E'])}`),
      lead: lead('w:- | w:- | w:- | <f> s:E4 s:F4 s:G#4 s:A4 s:B4 s:C5 s:D5 s:E5 h:-'),
      percussion: [drumBar({}), drumBar({}), drumBar({ clap: '..x. ..x. ..x. ..x.' }), roll()],
    },
  },
  played(
    'Tune',
    A,
    phrase(() => box()),
    { lead: lead(`<mf> ${TUNE_A}`) },
  ),
  played(
    'Refrain',
    B,
    phrase(() => claps()),
    { lead: lead(`<f> ${TUNE_B}`) },
  ),
  played(
    'Tune',
    A,
    phrase(() => box()),
    { lead: lead(`<mf> ${TUNE_A}`), second: lead(`<mp> ${BELOW_A}`) },
  ),
  played(
    'Refrain',
    B,
    phrase(() => claps()),
    { lead: lead(`<f> ${TUNE_B}`), second: lead(`<mf> ${BELOW_B}`) },
  ),
  played(
    'Solo',
    A,
    phrase(() => claps()),
    { lead: lead(`<f> ${SOLO}`) },
  ),
  played('Tune', A, [...times(4, [drumBar({ clap: '..x. ..x. ..x. ..x.' })]), box(), box(), box(), roll()], {
    lead: lead(`<mf> ${TUNE_A}`),
    bass: [...bass('w:- | w:- | w:- | w:-'), ...bass(`<mf> ${low(A.slice(4))}`)],
  }),
  played(
    'Refrain',
    B,
    phrase(() => claps()),
    { lead: lead(`<f> ${TUNE_B}`), second: lead(`<mf> ${BELOW_B}`) },
  ),
  {
    marker: 'Ending',
    bars: 4,
    parts: {
      rhythm: gtr(`<f> ${rumba(['F', 'E'])} | [Am] q:D! q:- h:- | [Am] w:Dr`),
      lead: lead(
        '<f> q:A4 q:C5 q:F5 e:E5 e:F5 | s:E5 s:F5 s:E5 s:D5 s:C5 s:B4 s:A4 s:G#4 q:B4 q:E5 | q:A4 s:E4 s:G#4 s:A4 s:B4 s:C5 s:D5 s:E5 s:G#5 q:- | w:A5~',
      ),
      bass: bass(`<f> ${low(['F', 'E'])} | q:A1 h.:- | w:A1`),
      percussion: [
        claps(),
        roll(),
        drumBar({ kick: 'X... .... .... ....', clap: 'X... .... .... ....' }),
        drumBar({ kick: 'x... .... .... ....' }),
      ],
    },
  },
]

export function buildRumba(): Arrangement {
  return arrange<Part>(
    { title: 'Orange Tree Courtyard', subtitle: 'Spanish rumba in A minor' },
    { fifths: 0, minor: true },
    TRACKS,
    SECTIONS,
  )
}
