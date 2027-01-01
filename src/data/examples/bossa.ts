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
 * "Paper Umbrella": bossa nova in A minor, 132 BPM, written for SereneTab. Nylon guitar with the
 * thumb on the beat and chords around it; the tune falls step by step through the circle of
 * fifths, first on a second guitar, then on the flute.
 *
 *   A  | Am7 | Dm7 | G7 | Cmaj7 | Fmaj7 | Bm7b5 | E7 | Am7 |
 *   B  | Dm7 | G7 | Cmaj7 | A7 | Dm7 | Bm7b5 | E7 | Am7 |
 */

const SHAPES = {
  Am7: '5x555x',
  Dm7: 'x5756x',
  G7: '3x343x',
  Cmaj7: 'x3545x',
  Fmaj7: '1x221x',
  Bm7b5: 'x2323x',
  E7: '0x010x',
  A7: '5x565x',
}
const A = ['Am7', 'Dm7', 'G7', 'Cmaj7', 'Fmaj7', 'Bm7b5', 'E7', 'Am7']
const B = ['Dm7', 'G7', 'Cmaj7', 'A7', 'Dm7', 'Bm7b5', 'E7', 'Am7']

const gtr = (text: string) => line(GUITAR, text, { shapes: SHAPES })
const tune = (text: string) => line(GUITAR, text)
const keys = (text: string) => line(GUITAR, text)
const bass = (text: string) => line(BASS, text)

const comp = (chords: string[]) =>
  each(chords, (chord, i) =>
    i % 2 === 0
      ? `[${chord}] q:R+4+3+2 e:4+3+2 e:- e:R e:4+3+2 e:- e:4+3+2`
      : `[${chord}] e:R e:4+3+2 e:- e:4+3+2 q:R+4+3+2 e:4+3+2 e:-`,
  )
const low = (chords: string[]) =>
  each(chords, (chord) => {
    const { root, fifth } = bassNotes(chord)
    return `q.:${root} e:${fifth} q.:${fifth} e:${root}`
  })
const VOICES: Record<string, string> = {
  Am7: 'G3+C4+E4',
  Dm7: 'F3+C4+E4',
  G7: 'F3+B3+E4',
  Cmaj7: 'E3+B3+D4',
  Fmaj7: 'E3+A3+C4',
  Bm7b5: 'F3+A3+D4',
  E7: 'G#3+B3+D4',
  A7: 'G3+C#4+E4',
}
const soft = (chords: string[]) => each(chords, (chord) => `w:${VOICES[chord]}`)

const FALLING = `
  q.:C5 e:B4 e:- q.:A4 | q.:F4 e:A4 h:D5~ | q.:B4 e:A4 e:- q.:G4 | q.:E4 e:G4 h:B4~ |
  q.:A4 e:G4 e:- q.:F4 | q.:D4 e:F4 h:A4~ |`
const A1 = `${FALLING} e:G#4 e:B4 e:D5 e:F5 q:E5 q:D5 | h.:C5~ q:-`
const A2 = `${FALLING} e:G#4 e:A4 e:B4 e:D5 q:C5 q:B4 | h.:A4~ q:-`
const TUNE_B = `
  h.:F5~ q:E5 | q.:D5 e:B4 h:G4~ | h.:E5~ q:D5 | q.:C#5 e:A4 h:G4~ |
  h.:D5~ q:C5 | q.:B4 e:A4 h:F4~ | q:E4 q:G#4 q:B4 q:D5 | h.:C5~ q:-`
const SOLO = `
  {solo} e:- e:A4 e:C5 e:E5 e:G5 e:E5 e:C5 e:A4 | q.:F5 e:E5 e:D5 e:C5 e:A4 e:F4 |
  e:G4 e:B4 e:D5 e:F5 q:E5 e:D5 e:B4 | h:G4 e:B4 e:C5 e:E5 e:G5 |
  q.:A5~ e:G5 e:F5 e:E5 e:C5 e:A4 | e:B4 e:D5 e:F5 e:A5 q:F5 q:D5 | e:E5 e:F5 e:E5 e:D5 e:C5 e:B4 e:G#4 e:B4 | h.:A4~ q:- |
  e3:A4 e3:C5 e3:E5 q:A5~ q:G5 q:E5 | q:F5 q:D5 e:F5 e:E5 e:D5 e:C5 | e3:B4 e3:D5 e3:F5 q:A5 q:G5 q:F5 | q:E5 q:G4 h:B4~ |
  e:C5 e:A4 e:F4 e:A4 e:C5 e:E5 q:A5 | q:A5 e:F5 e:D5 q:B4 q:D5 | e:G#4 e:B4 e:D5 e:F5 e:E5 e:D5 e:C5 e:B4 | h.:A4~ q:-`
/** Thirds and sixths under the flute. */
const SECOND_B = `
  h.:D5 q:C5 | q.:B4 e:G4 h:E4 | h.:C5 q:B4 | q.:A4 e:G4 h:E4 | h.:A4 q:A4 | q.:F4 e:F4 h:D4 | q:D4 q:E4 q:G#4 q:B4 | h.:E4 q:-`

const bossa = (bar: number, more: DrumGrid = {}) =>
  drumBar(
    {
      hat: 'x.x. x.x. x.x. x.x.',
      stick: bar % 2 === 0 ? 'x... ..x. .... x...' : '.... x... ..x. ....',
      kick: 'x... ..x. x... ..x.',
      ...more,
    },
    { dynamic: 'p' },
  )
const eight = Array.from({ length: 8 }, (_, bar) =>
  bossa(bar, bar === 7 ? { tambourine: '.... .... x.x. x.x.' } : {}),
)

type Part = 'guitar' | 'lead' | 'flute' | 'piano' | 'bass' | 'drums'

const TRACKS: Record<Part, PartTrack> = {
  guitar: part('Nylon Guitar', GUITAR, 24, 'green', [94, 40, 20]),
  lead: part('Second Guitar', GUITAR, 24, 'orange', [126, 84, 28]),
  flute: part('Flute', GUITAR, 73, 'red', [54, 70, 40]),
  piano: part('Electric Piano', GUITAR, 4, 'purple', [82, 98, 28, 30]),
  bass: part('Double Bass', BASS, 32, 'blue', [92, 62, 8]),
  drums: drumPart(74, 16),
}

const played = (marker: string, chords: string[], more: Partial<Section<Part>['parts']>): Section<Part> => ({
  marker,
  bars: chords.length,
  parts: {
    guitar: gtr(`<mp> ${comp(chords)}`),
    bass: bass(`<mf> ${low(chords)}`),
    drums: times(chords.length / 8, eight),
    ...more,
  },
})

const SECTIONS: Section<Part>[] = [
  { marker: 'Intro', bars: 4, bpm: 132, parts: { guitar: gtr(`<mp> ${comp(['Am7', 'Dm7', 'E7', 'Am7'])}`) } },
  played('A', A, { lead: tune(`<mf> ${A1}`) }),
  played('A', A, { lead: tune(`<mf> ${A2}`), piano: keys(`<p> ${soft(A)}`) }),
  played('B', B, { flute: tune(`<mf> ${TUNE_B}`), piano: keys(`<p> ${soft(B)}`) }),
  played('A', A, { flute: tune(`<mf> ${A2}`), piano: keys(`<p> ${soft(A)}`) }),
  played('Guitar solo', [...A, ...A], {
    lead: tune(`<f> ${SOLO}`),
    piano: keys(`<p> ${soft([...A, ...A])}`),
  }),
  played('B', B, {
    flute: tune(`<mf> ${TUNE_B}`),
    lead: tune(`<mp> ${SECOND_B}`),
    piano: keys(`<p> ${soft(B)}`),
  }),
  played('A', A, { flute: tune(`<mf> ${A2}`), lead: tune(`<mf> ${A2}`), piano: keys(`<p> ${soft(A)}`) }),
  {
    marker: 'Ending',
    bars: 4,
    parts: {
      guitar: gtr(`<mp> ${comp(['Bm7b5', 'E7'])} | [Am7] q:R+4+3+2 h.:- | {let it ring} [Am7] w:Cr`),
      lead: tune('<mp> q.:D4 e:F4 h:A4~ | e:G#4 e:A4 e:B4 e:D5 q:C5 q:B4 | h.:A4~ q:- | w:E5n'),
      flute: tune('<mp> w:- | w:- | q:- q:C5 q:E5 q:G5 | w:B5~'),
      bass: bass(`<mp> ${low(['Bm7b5', 'E7'])} | h.:A1 q:E1 | w:A1`),
      drums: [bossa(0), bossa(1), bossa(0), lastHit('pp')],
    },
  },
]

export function buildBossa(): Arrangement {
  return arrange<Part>(
    { title: 'Paper Umbrella', subtitle: 'Bossa nova in A minor' },
    { fifths: 0, minor: true },
    TRACKS,
    SECTIONS,
  )
}
