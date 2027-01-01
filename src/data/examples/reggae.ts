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
 * "Mango Weather": reggae in D, 84 BPM, written for SereneTab. Chopped guitar between the beats,
 * a bubbling organ, a bass that carries its own tune, horns in the chorus and a dub break.
 *
 *   Verse  | D | G | D | A | D | G | D | A |     Chorus  | D | A | Bm | G | D | A | G | D |
 */

const SHAPES = { D: 'xx7775', G: 'xx5433', A: 'xx7655', Bm: 'xx9777' }
const VERSE = ['D', 'G', 'D', 'A', 'D', 'G', 'D', 'A']
const CHORUS = ['D', 'A', 'Bm', 'G', 'D', 'A', 'G', 'D']

const gtr = (text: string) => line(GUITAR, text, { shapes: SHAPES })
const tune = (text: string) => line(GUITAR, text)
const organ = (text: string) => line(GUITAR, text)
const bass = (text: string) => line(BASS, text)

const skank = (chords: string[]) =>
  each(chords, (chord) => `[${chord}] e:- e:C!. e:- e:C!. e:- e:C!. e:- s:C!. s:U.`)
const VOICES: Record<string, string> = { D: 'F#3+A3+D4', G: 'G3+B3+D4', A: 'E3+A3+C#4', Bm: 'F#3+B3+D4' }
/** Left hand on the beat's second sixteenth, right hand on the off-beat. */
const bubble = (chords: string[]) =>
  each(chords, (chord) => Array(4).fill(`s:- s:${VOICES[chord]}. s:${VOICES[chord]}. s:-`).join(' '))
const roots = (chords: string[]) =>
  each(chords, (chord, i) => {
    const { root, third, upperFifth, sixth } = bassNotes(chord)
    return i % 2 === 0
      ? `e.:${root}! s:${root} e:${third} e:${upperFifth} e:- e:${sixth} e:${upperFifth} e:${third}`
      : `q:${root}! e:- e:${root} e:${third} e:${upperFifth} q:${root}`
  })

const VERSE_TUNE = `
  e:- e:A4 e:A4 e:B4 q.:A4 e:F#4 | q:G4 e:F#4 e:E4 h:D4~ | e:- e:A4 e:A4 e:B4 q.:D5 e:B4 | h:A4~ q:- e:E4 e:F#4 |
  q.:A4 e:F#4 q:A4 q:B4 | q:D5 e:B4 e:A4 h:B4~ | q:A4 e:F#4 e:E4 q:D4 q:F#4 | h.:E4~ q:-`
const CHORUS_TUNE = `
  q.:F#5 e:E5 q:D5 q:A4 | q.:E5 e:D5 h:C#5~ | q.:D5 e:C#5 q:B4 q:D5 | h.:B4~ q:- |
  q.:F#5 e:E5 q:D5 q:F#5 | q:E5 e:C#5 e:E5 h:A5~ | q:G5 e:F#5 e:E5 q:D5 q:B4 | h.:D5~ q:-`
const HORNS = `
  q.:D5 e:C#5 q:A4 q:F#4 | q.:C#5 e:B4 h:A4 | q.:B4 e:A4 q:F#4 q:B4 | h.:G4 q:- |
  q.:D5 e:C#5 q:A4 q:D5 | q:C#5 e:A4 e:C#5 h:E5 | q:B4 e:A4 e:G4 q:B4 q:G4 | h.:A4 q:-`
/** Muted notes that double the bass line an octave up. */
const MUTED = `
  e.:D3p s:D3p e:F#3p e:A3p e:- e:B3p e:A3p e:F#3p | q:G3p e:- e:G3p e:B3p e:D4p q:G3p |
  e.:D3p s:D3p e:F#3p e:A3p e:- e:B3p e:A3p e:F#3p | q:A3p e:- e:A3p e:C#4p e:E4p q:A3p`

const oneDrop = (more: DrumGrid = {}) =>
  drumBar(
    { hat: 'x.xo x.x. x.xo x.x.', stick: '.... .... X... ....', kick: '.... .... X... ....', ...more },
    { dynamic: 'mf' },
  )
const steppers = (more: DrumGrid = {}) =>
  drumBar(
    { hat: 'x.x. x.x. x.x. x.x.', snare: '.... .... X... ....', kick: 'x... x... x... x...', ...more },
    { dynamic: 'mf' },
  )
const fill = () =>
  drumBar(
    {
      snare: '.... .... X.xx ....',
      tomHigh: '.... .... .... x.x.',
      floor: '.... .... .... .x.X',
      kick: 'x... .... x... ....',
      hat: 'x.x. x.x. .... ....',
    },
    { dynamic: 'mf' },
  )
const verseDrums = [
  ...times(3, [oneDrop()]),
  oneDrop({ open: '.... .... .... ..x.', hat: 'x.xo x.x. x.xo x...' }),
  ...times(3, [oneDrop()]),
  fill(),
]
const chorusDrums = [
  steppers({ crash: 'x... .... .... ....', hat: '..x. x.x. x.x. x.x.' }),
  ...times(6, [steppers()]),
  fill(),
]

type Part = 'skank' | 'muted' | 'melodica' | 'horns' | 'organ' | 'bass' | 'drums'

const TRACKS: Record<Part, PartTrack> = {
  skank: part('Rhythm Guitar', GUITAR, 27, 'green', [98, 34, 30]),
  muted: part('Muted Guitar', GUITAR, 27, 'orange', [112, 92, 20]),
  melodica: part('Melodica', GUITAR, 22, 'red', [104, 66, 44]),
  horns: part('Horns', GUITAR, 61, 'orange', [72, 82, 30]),
  organ: part('Organ', GUITAR, 16, 'purple', [66, 100, 20]),
  bass: part('Bass', BASS, 33, 'blue', [92, 63, 2]),
  drums: drumPart(66, 22),
}

const verse = {
  marker: 'Verse',
  bars: 8,
  parts: {
    skank: gtr(`<mf> ${skank(VERSE)}`),
    melodica: tune(`<mf> ${VERSE_TUNE}`),
    organ: organ(`<mp> ${bubble(VERSE)}`),
    bass: bass(`<f> ${roots(VERSE)}`),
    drums: verseDrums,
  },
}
const verse2 = { ...verse, parts: { ...verse.parts, muted: times(2, tune(`<mp> ${MUTED}`)) } }
const chorus = {
  marker: 'Chorus',
  bars: 8,
  parts: {
    skank: gtr(`<mf> ${skank(CHORUS)}`),
    melodica: tune(`<f> ${CHORUS_TUNE}`),
    horns: tune(`<mf> ${HORNS}`),
    organ: organ(`<mp> ${bubble(CHORUS)}`),
    bass: bass(`<f> ${roots(CHORUS)}`),
    drums: chorusDrums,
  },
}

const SECTIONS: Section<Part>[] = [
  {
    marker: 'Intro',
    bars: 4,
    bpm: 84,
    parts: {
      skank: gtr(`<mf> ${skank(VERSE.slice(0, 4))}`),
      organ: organ(`w:- | w:- | <mp> ${bubble(['D', 'A'])}`),
      bass: bass(`w:- | w:- | <f> ${roots(['D', 'A'])}`),
      drums: [
        drumBar({ tomHigh: 'x.xx .... .... ....', floor: '.... x.X. .... ....' }),
        ...times(2, [oneDrop()]),
        fill(),
      ],
    },
  },
  verse,
  chorus,
  verse2,
  chorus,
  {
    marker: 'Dub',
    bars: 8,
    parts: {
      skank: gtr(
        '<mp> [D] e:- e:C!. h.:- | w:- | [D] e:- e:C!. e:- e:C!. h:- | w:- | w:- | [G] e:- e:C!. h.:- | w:- | [A] e:- e:C!. e:- e:C!. e:- e:C!. e:- e:C!.',
      ),
      melodica: tune(
        '<mp> w:- | w:- | w:- | h:- e:- e:A4 e:B4 e:D5 | h.:A4~ q:- | w:- | e:- e:F#4 e:A4 e:B4 h:D5~ | h:E5~ h:-',
      ),
      bass: bass(`<f> ${roots(VERSE)}`),
      drums: [
        oneDrop(),
        oneDrop(),
        oneDrop({ hat: '.' }),
        fill(),
        oneDrop(),
        oneDrop({ hat: '.' }),
        oneDrop(),
        fill(),
      ],
    },
  },
  chorus,
  {
    marker: 'Ending',
    bars: 4,
    parts: {
      skank: gtr(`<mp> ${skank(['G', 'A'])} | [D] e:- e:C!. e:- e:C!. h:- | [D] w:Cr`),
      melodica: tune('<mf> q:G5 e:F#5 e:E5 q:D5 q:B4 | q:C#5 e:B4 e:A4 h:E4~ | q:F#4 e:E4 e:F#4 h:D4~ | w:='),
      organ: organ(`<mp> ${bubble(['G', 'A', 'D'])} | w:F#3+A3+D4`),
      bass: bass(`<f> ${roots(['G', 'A'])} | q:D2 e:F#2 e:A2 h:D2 | w:D2`),
      drums: [
        oneDrop(),
        fill(),
        drumBar({ kick: 'x... .... .... ....', stick: 'x... .... .... ....' }),
        lastHit('mp'),
      ],
    },
  },
]

export function buildReggae(): Arrangement {
  return arrange<Part>({ title: 'Mango Weather', subtitle: 'Reggae in D' }, { fifths: 2 }, TRACKS, SECTIONS)
}
