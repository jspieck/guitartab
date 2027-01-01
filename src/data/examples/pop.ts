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
 * "Velvet Elevator": disco pop in A minor, 112 BPM, written for SereneTab. Sixteenth-note funk
 * guitar over a busy bass; a clean lead guitar sings the tune.
 *
 *   Verse, solo  | Am7 | D9 | Fmaj7 | Em7 |      Pre-chorus  | Dm7 | Em7 | Fmaj7 | G |
 *   Chorus       | Fmaj7 | G | Am7 | C | Fmaj7 | G | Em7 | Am7 |
 */

const SHAPES = {
  Am7: 'xx5555',
  D9: 'x54555',
  Fmaj7: 'xx3555',
  Em7: 'x79787',
  Dm7: 'x57565',
  G: 'xx5433',
  C: 'xx5553',
}
const VERSE = ['Am7', 'D9', 'Fmaj7', 'Em7', 'Am7', 'D9', 'Fmaj7', 'Em7']
const PRE = ['Dm7', 'Em7', 'Fmaj7', 'G']
const CHORUS = ['Fmaj7', 'G', 'Am7', 'C', 'Fmaj7', 'G', 'Em7', 'Am7']

const gtr = (text: string) => line(GUITAR, text, { shapes: SHAPES })
const lead = (text: string, position = 5) => line(GUITAR, text, { position })
const keys = (text: string) => line(GUITAR, text)
const bass = (text: string) => line(BASS, text)
const each = (chords: string[], play: (chord: string, i: number) => string) => chords.map(play).join('|')

/** The right hand never stops; the left lets only some strokes sound. */
const funk = (chords: string[]) =>
  each(chords, (chord, i) =>
    i % 2 === 0
      ? `[${chord}] s:D! s:X s:X s:U s:X s:X s:D s:U s:X s:X s:D! s:X s:X s:U s:D s:X`
      : `[${chord}] s:D! s:X s:X s:U s:X s:X s:D s:U s:X s:U s:X s:D! s:X s:D s:U s:X`,
  )

const VERSE_1 = `
  <mf> e:- e:E4 e:G4 e:A4 q:C5 e:A4 e:G4 | q.:A4 e:F#4 h:-  |
  e:- e:E4 e:G4 e:A4 q:C5 e:D5 e:C5 | q.:B4 e:G4 h:- |
  e:- e:E4 e:G4 e:A4 q:C5 e:A4 e:C5 | q.:D5 e:C5 q:A4 e:F#4 e:A4 |
  q:C5 e:A4 e:G4 q:A4 e:C5 e:A4 | h:G4~ h:-`
const VERSE_2 = `
  <mf> e:- e:E4 e:G4 e:A4 q:C5 e:A4 e:G4 | q.:A4 e:F#4 e:- e:A4 e:C5/ e:A4 |
  e:- e:E4 e:G4 e:A4 q:C5 e:D5 e:C5 | q.:B4 e:G4 e:- e:B4 e:D5/ e:B4 |
  e:- e:E4 e:G4 e:A4 q:C5 e:A4 e:C5 | q.:D5 e:C5 q:A4 e:F#4 e:A4 |
  q:C5 e:A4 e:G4 q:A4 e:C5 e:D5 | h:B4~ h:-`
const PRE_TUNE = `
  <mf> q:A4 e:A4 e:G4 q:F4 e:G4 e:A4 | q:B4 e:B4 e:A4 q:G4 e:A4 e:B4 |
  q:C5 e:C5 e:B4 q:A4 e:B4 e:C5 | <f> h:D5~ q:B4 q:G4`
/** Long-long-short, climbing each time; the last line comes home. */
const HOOK = `
  <f> q.:A4! q.:C5 q:E5 | q.:D5 e:B4 h:G4~ | q.:A4! q.:C5 q:E5 | e:G5 e:E5 q:D5 h:C5~ |
  q.:A4! q.:C5 q:F5 | e:E5 e:D5 q:B4 h:D5~ | e:- e:B4 e:D5 e:E5 q:G5 e:E5 e:D5 | h.:A4~ q:-`
const SOLO = `
  <f> {solo} @8 e:- s:G4 s:A4 e:C5. e:A4. e:- s:C5h s:D5 e:C5 e:A4 | q:D5v~ e:C5 e:A4 q:F#4~ q:- |
  e:- s:G4 s:A4 e:C5. e:A4. e:- s:D5h s:E5 e:D5 e:C5 | q:D5^~ e:D5 e:B4 h:G4~ |
  s:E5h s:D5 s:C5 s:A4 s:D5h s:C5 s:A4 s:G4 q:A4 e:C5 e:E5 | @10 q.:F#5~ e:E5 q:D5 q:A4 |
  @12 e:C5 e:E5 e:A5 e:G5 q.:E5~ e:C5 | q:D5 e:E5 e:G5 h:E5~`

const VOICES: Record<string, string> = {
  Am7: 'G3+C4+E4',
  D9: 'F#3+C4+E4',
  Fmaj7: 'A3+C4+E4',
  Em7: 'G3+B3+D4',
  Dm7: 'F3+A3+C4',
  G: 'G3+B3+D4',
  C: 'G3+C4+E4',
}
const pads = (chords: string[]) => keys(`<mp> ${each(chords, (chord) => `w:${VOICES[chord]}`)}`)
const pushes = (chords: string[]) =>
  keys(`<mp> ${each(chords, (chord) => `q.:${VOICES[chord]} e:${VOICES[chord]}. e:- q.:${VOICES[chord]}`)}`)
/** The brass answers in the gaps, every other bar. */
const stabs = (chords: string[]) =>
  keys(
    `<f> ${each(chords, (chord, i) => (i % 2 === 0 ? 'w:-' : `h:- e:- e:${VOICES[chord]}!. e:- e:${VOICES[chord]}!.`))}`,
  )
const STRINGS_CHORUS = keys('<mf> w:A4 | w:B4 | w:C5 | w:G4 | w:A4 | w:B4 | w:B4 | w:C5')

/** Root, octave and the note that leads on. */
const ROOTS: Record<string, [string, string, string]> = {
  Am7: ['A1', 'A2', 'G1'],
  D9: ['D2', 'D3', 'C2'],
  Fmaj7: ['F1', 'F2', 'E1'],
  Em7: ['E1', 'E2', 'G1'],
  Dm7: ['D2', 'D3', 'C2'],
  G: ['G1', 'G2', 'F1'],
  C: ['C2', 'C3', 'B1'],
}
const groove = (chords: string[]) =>
  bass(
    `<mf> ${each(chords, (chord) => {
      const [low, high, next] = ROOTS[chord]
      return `e.:${low}! s:${low} e:- s:${high}. s:${low} e:- e:${next} e:${low} e:${high}.`
    })}`,
  )
const disco = (chords: string[]) =>
  bass(
    `<f> ${each(chords, (chord) => {
      const [low, high, next] = ROOTS[chord]
      return `e:${low}! e:${high}. e:${low} s:${high}. s:${high}x e:${low} e:${high}. e:${next} e:${high}.`
    })}`,
  )

const pocket = (more: DrumGrid = {}) =>
  drumBar({
    hat: 'x.xo x.x. x.xo x.x.',
    snare: '.... X..o .o.. X...',
    kick: 'x... ..x. x.x. ....',
    ...more,
  })
const pocketTurn = () =>
  pocket({ snare: '.... X..o .o.. X.xx', hat: 'x.xo x.x. x.xo x...', open: '.... .... .... ....' })
const dance = (crash = false) =>
  drumBar(
    {
      kick: 'x... x... x... x...',
      snare: '.... X... .... X...',
      hat: crash ? '...x x..x x..x x..x' : 'x..x x..x x..x x..x',
      open: '..x. ..x. ..x. ..x.',
      crash: crash ? 'X... .... .... ....' : '.',
    },
    { dynamic: 'f' },
  )
const fill = () =>
  drumBar(
    {
      kick: 'x... x... x... x...',
      snare: '.... X... x.xx ....',
      hat: 'x.x. x.x. .... ....',
      tomHigh: '.... .... .... xx..',
      floor: '.... .... .... ..XX',
    },
    { dynamic: 'f' },
  )
const verseDrums = times(2, [pocket(), pocket(), pocket(), pocketTurn()])
const chorusDrums = [dance(true), ...times(3, [dance()]), dance(true), ...times(2, [dance()]), fill()]

type Part = 'funk' | 'lead' | 'keys' | 'brass' | 'strings' | 'bass' | 'drums'

const verse = (tune: string) => ({
  marker: 'Verse',
  bars: 8,
  parts: {
    funk: gtr(`<mp> ${funk(VERSE)}`),
    lead: lead(tune),
    keys: pads(VERSE),
    bass: groove(VERSE),
    drums: verseDrums,
  },
})
const pre = {
  marker: 'Pre-chorus',
  bars: 4,
  parts: {
    funk: gtr(`<mf> ${funk(PRE)}`),
    lead: lead(PRE_TUNE),
    keys: pushes(PRE),
    strings: keys('<p> w:F4< | w:G4 | w:A4 | <mf> w:B4'),
    bass: groove(PRE),
    drums: [pocket(), pocket(), pocket(), fill()],
  },
}
const chorus = {
  marker: 'Chorus',
  bars: 8,
  parts: {
    funk: gtr(`<mf> ${funk(CHORUS)}`),
    lead: lead(HOOK, 10),
    keys: pushes(CHORUS),
    brass: stabs(CHORUS),
    strings: STRINGS_CHORUS,
    bass: disco(CHORUS),
    drums: chorusDrums,
  },
}

const TRACKS: Record<Part, PartTrack> = {
  funk: {
    name: 'Funk Guitar',
    strings: GUITAR,
    program: 27,
    color: COLORS.green,
    mix: { volume: 92, balance: 24, reverb: 12, chorus: 36 },
  },
  lead: {
    name: 'Lead Guitar',
    strings: GUITAR,
    program: 27,
    color: COLORS.red,
    mix: { volume: 124, balance: 68, reverb: 34, chorus: 20 },
  },
  keys: {
    name: 'Electric Piano',
    strings: GUITAR,
    program: 4,
    color: COLORS.purple,
    mix: { volume: 62, balance: 98, reverb: 24, chorus: 30 },
  },
  brass: {
    name: 'Brass',
    strings: GUITAR,
    program: 61,
    color: COLORS.orange,
    mix: { volume: 50, balance: 88, reverb: 22 },
  },
  strings: {
    name: 'Strings',
    strings: GUITAR,
    program: 48,
    color: COLORS.orange,
    mix: { volume: 44, balance: 44, reverb: 44 },
  },
  bass: {
    name: 'Bass',
    strings: BASS,
    program: 33,
    color: COLORS.blue,
    mix: { volume: 92, balance: 63 },
  },
  drums: {
    name: 'Drums',
    strings: DRUM_STRINGS,
    program: 0,
    drums: true,
    color: COLORS.grey,
    mix: { volume: 62, balance: 63, reverb: 10 },
  },
}

const SECTIONS: Section<Part>[] = [
  {
    marker: 'Intro',
    bars: 8,
    bpm: 112,
    parts: {
      funk: gtr(`<mp> {funk strumming} ${funk(VERSE)}`),
      bass: [...bass('w:- | w:- | w:- | h.:- s:E1 s:G1 s:A1 s:G1'), ...groove(VERSE.slice(4))],
      drums: [
        ...times(3, [drumBar({ hat: 'x.xo x.x. x.xo x.x.' }, { dynamic: 'mp' })]),
        drumBar({ hat: 'x.xo x.x. .... ....', snare: '.... .... x.xx xxXX' }),
        ...verseDrums.slice(0, 4),
      ],
    },
  },
  verse(VERSE_1),
  pre,
  chorus,
  verse(VERSE_2),
  pre,
  chorus,
  {
    marker: 'Bass break',
    bars: 4,
    parts: {
      bass: bass(`
        <f> {bass alone} e.:A1! s:A1 e:- s:A2! s:G2 e:E2 s:D2h s:E2 e:G1 e:A1 |
        e.:A1! s:A1 e:- s:C3! s:A2 e:G2 s:E2 s:D2 e:C2 e:B1 |
        e.:A1! s:A1 e:- s:A2! s:G2 e:E2 s:D2h s:E2 e:G1 e:A1 |
        s:A1 s:A1x s:C2 s:D2 s:E2 s:E2x s:G2 s:A2 q:C3~ e:G2 e:E2`),
      drums: [
        ...times(3, [
          drumBar({ kick: 'x... x... x... x...', clap: '.... x... .... x...', hat: '..x. ..x. ..x. ..x.' }),
        ]),
        fill(),
      ],
    },
  },
  {
    marker: 'Solo',
    bars: 8,
    parts: {
      funk: gtr(`<mp> ${funk(VERSE)}`),
      lead: lead(SOLO),
      keys: pushes(VERSE),
      bass: groove(VERSE),
      drums: [...verseDrums.slice(0, 7), fill()],
    },
  },
  chorus,
  {
    marker: 'Outro',
    bars: 5,
    parts: {
      funk: gtr(`<mf> ${funk(['Fmaj7', 'G', 'Am7', 'Am7'])} | [Am7] w:Dr`),
      lead: lead('<mf> q.:A4! q.:C5 q:E5 | q.:D5 e:B4 h:G4~ | q.:A4! q.:C5 q:E5 | h.:A5/1~ q:- | w:A4~', 10),
      keys: pads(['Fmaj7', 'G', 'Am7', 'Am7', 'Am7']),
      strings: keys('<mp> w:A4 | w:B4 | w:C5 | w:= | w:E5'),
      bass: [...disco(['Fmaj7', 'G', 'Am7', 'Am7']), ...bass('w:A1')],
      drums: [
        dance(true),
        dance(),
        dance(),
        fill(),
        drumBar({ crash: 'X... .... .... ....', kick: 'x... .... .... ....' }),
      ],
    },
  },
]

export function buildPop(): Arrangement {
  return arrange<Part>(
    { title: 'Velvet Elevator', subtitle: 'Disco pop in A minor' },
    { fifths: 0, minor: true },
    TRACKS,
    SECTIONS,
  )
}
