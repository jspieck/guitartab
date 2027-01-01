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
 * "Shoelace Riot": punk rock in D, 184 BPM, written for SereneTab. Power chords in eighths, two
 * guitars, a tune to shout along to and eight bars of half time.
 *
 *   Verse  | D | D | G | A |     Chorus  | D | A | Bm | G |     Bridge  | Bm | G | D | A | Bm | G | Em | A |
 */

const SHAPES = { D: 'x577xx', A: '577xxx', Bm: '799xxx', G: '355xxx', Em: '022xxx' }
const VERSE = ['D', 'D', 'G', 'A', 'D', 'D', 'G', 'A']
const CHORUS = ['D', 'A', 'Bm', 'G', 'D', 'A', 'Bm', 'G']
const BRIDGE = ['Bm', 'G', 'D', 'A', 'Bm', 'G', 'Em', 'A']

const gtr = (text: string) => line(GUITAR, text, { shapes: SHAPES })
const lead = (text: string) => line(GUITAR, `<f> ${text}`, { position: 5 })
const bass = (chords: string[], dynamic = 'f') =>
  line(
    BASS,
    `<${dynamic}> ${each(chords, (chord) =>
      Array(8)
        .fill(`e:${bassNotes(chord).root}`)
        .join(' '),
    )}`,
  )

const muted = (chords: string[]) =>
  each(chords, (chord) => `[${chord}] e:C! e:Cp e:Cp e:C! e:Cp e:Cp e:C! e:Cp`)
const open = (chords: string[]) => each(chords, (chord) => `[${chord}] e:C! e:C e:C e:C e:C! e:C e:C e:C`)
const rung = (chords: string[]) => each(chords, (chord) => `[${chord}] w:C!~`)

const VERSE_TUNE = `
  e:F#4 e:F#4 q:F#4 e:E4 e:F#4 q:A4 | q:A4 e:F#4 e:E4 h:D4~ | e:G4 e:G4 q:G4 e:A4 e:G4 q:B4 | q:A4 e:G4 e:F#4 h:E4~ |
  e:F#4 e:F#4 q:F#4 e:E4 e:F#4 q:A4 | q:A4 e:B4 e:A4 h:F#4~ | e:B4 e:B4 q:B4 e:D5 e:B4 q:A4 | h.:A4~ q:-`
const HOOK = `
  @9 h:D5! e:C#5 e:D5 q:E5 | h:C#5 q:A4 q:- | h:D5! e:C#5 e:D5 q:F#5 | q:D5 e:B4 e:D5 h:B4~ |
  h:F#5! e:E5 e:D5 q:E5 | h:C#5 q:E5 q:C#5 | h:D5! e:C#5 e:D5 q:B4 | h:D5~ q:B4 q:D5`
const HOOK_BELOW = `
  @5 h:A4! e:A4 e:A4 q:C#5 | h:A4 q:E4 q:- | h:B4! e:A4 e:B4 q:D5 | q:B4 e:G4 e:B4 h:G4~ |
  @7 h:D5! e:C#5 e:A4 q:C#5 | @5 h:A4 q:C#5 q:A4 | h:B4! e:A4 e:B4 q:F#4 | h:B4~ q:G4 q:B4`
const BRIDGE_TUNE = `
  @10 h.:F#5~ q:E5 | h:D5 h:B4~ | h.:A4~ q:D5 | h:C#5~ h:E5 | h.:F#5~ q:E5 | h:D5 h:G5~ | h:G5 h:E5 | h:C#5~ h:E5z`

const loud = { dynamic: 'f' }
const fast = (more: DrumGrid = {}) =>
  drumBar(
    { hat: 'x.x. x.x. x.x. x.x.', snare: '.... X... .... X...', kick: 'x... ..x. x.x. ....', ...more },
    loud,
  )
const wild = (crash = false) =>
  fast({
    hat: '.',
    open: crash ? '..x. x.x. x.x. x.x.' : 'x.x. x.x. x.x. x.x.',
    crash: crash ? 'X... .... .... ....' : '.',
  })
const half = () =>
  drumBar({ crash: 'x... .... x... ....', snare: '.... .... X... ....', kick: 'x... ..x. .... ..x.' }, loud)
const fill = () =>
  drumBar(
    {
      snare: 'XxXx .... xx.. XXXX',
      tomHigh: '.... XxXx .... ....',
      floor: '.... .... ..xx ....',
      kick: 'x... x... x... x...',
    },
    loud,
  )
const verseDrums = [...times(7, [fast()]), fill()]
const chorusDrums = [wild(true), wild(), wild(), wild(), wild(true), wild(), wild(), fill()]

type Part = 'guitar1' | 'guitar2' | 'lead' | 'bass' | 'drums'

const TRACKS: Record<Part, PartTrack> = {
  guitar1: part('Guitar 1', GUITAR, 29, 'green', [98, 12, 6]),
  guitar2: part('Guitar 2', GUITAR, 30, 'orange', [92, 115, 6]),
  lead: part('Lead Guitar', GUITAR, 29, 'red', [112, 63, 20]),
  bass: part('Bass', BASS, 34, 'blue', [98, 63, 2]),
  drums: drumPart(58),
}

const verse = {
  marker: 'Verse',
  bars: 8,
  parts: {
    guitar1: gtr(`<f> ${muted(VERSE)}`),
    lead: lead(VERSE_TUNE),
    bass: bass(VERSE),
    drums: verseDrums,
  },
}
const verseWithTwo = { ...verse, parts: { ...verse.parts, guitar2: gtr(`<f> ${muted(VERSE)}`) } }
const chorus = {
  marker: 'Chorus',
  bars: 16,
  parts: {
    guitar1: gtr(`<f> ${open([...CHORUS, ...CHORUS])}`),
    guitar2: [...gtr(`<f> ${open(CHORUS)}`), ...lead(HOOK_BELOW)],
    lead: lead(`${HOOK} | ${HOOK}`),
    bass: bass([...CHORUS, ...CHORUS]),
    drums: times(2, chorusDrums),
  },
}

const SECTIONS: Section<Part>[] = [
  {
    marker: 'Intro',
    bars: 8,
    bpm: 184,
    parts: {
      guitar1: gtr(`<f> ${open(CHORUS)}`),
      guitar2: [...gtr('w:- | w:- | w:- | w:-'), ...gtr(`<f> ${open(CHORUS.slice(4))}`)],
      bass: [...line(BASS, 'w:- | w:- | w:- | h:- e:G1 e:G1 e:A1 e:C#2'), ...bass(CHORUS.slice(4))],
      drums: [
        ...times(3, [drumBar({ kick: 'x... x... x... x...' }, loud)]),
        fill(),
        ...chorusDrums.slice(0, 3),
        fill(),
      ],
    },
  },
  verse,
  verseWithTwo,
  chorus,
  verseWithTwo,
  chorus,
  {
    marker: 'Half time',
    bars: 8,
    parts: {
      guitar1: gtr(`<f> ${rung(BRIDGE)}`),
      guitar2: gtr(`<mf> ${rung(BRIDGE.slice(0, 4))} | ${muted(BRIDGE.slice(4))}`),
      lead: lead(BRIDGE_TUNE),
      bass: bass(BRIDGE),
      drums: [
        ...times(7, [half()]),
        drumBar({ snare: 'xxxx xxxx xxxx XXXX', kick: 'x... x... x... x...' }, loud),
      ],
    },
  },
  chorus,
  {
    marker: 'Ending',
    bars: 3,
    parts: {
      guitar1: gtr('<f> [G] q:C! q:- [A] q:C! q:- | [D] e:C! e:C q:C! h:- | [D] w:C!~'),
      guitar2: gtr('<f> [G] q:C! q:- [A] q:C! q:- | [D] e:C! e:C q:C! h:- | [D] w:C!~'),
      lead: lead('@9 q:D5 q:- q:E5 q:- | e:D5 e:D5 q:D5 h:- | w:D5~'),
      bass: line(BASS, '<f> q:G1 q:- q:A1 q:- | e:D2 e:D2 q:D2 h:- | w:D2'),
      drums: [
        drumBar({ crash: 'X... .... X... ....', kick: 'x... .... x... ....' }, loud),
        drumBar({ snare: 'X.X. X... .... XXXX', kick: 'x.x. x... .... ....' }, loud),
        lastHit(),
      ],
    },
  },
]

export function buildPunk(): Arrangement {
  return arrange<Part>(
    { title: 'Shoelace Riot', subtitle: 'Punk rock in D' },
    { fifths: 2 },
    TRACKS,
    SECTIONS,
  )
}
