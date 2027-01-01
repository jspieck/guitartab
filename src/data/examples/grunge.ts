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
import { drumPart, each, lastHit, part } from './parts'
import { riffBass, riffOn } from './heavy'

/**
 * "Basement Weather": grunge in D minor, drop D tuning, 112 BPM, written for SereneTab. Clean,
 * slightly seasick verses, loud choruses, a riff that leans on the off-beat.
 *
 *   Verse  | Dm | F | G | Bb | Dm | F | G | A |     Chorus  | D5 | F5 | G5 | Bb5 C5 |
 */

const DROP_D = [38, 45, 50, 55, 59, 64]
const BASS_DROP_D = [26, 33, 38, 43]
const SHAPES = { Dm: 'x00231', F: 'x03211', G: 'x20003', Bb: 'x13331', A: 'x02220' }
const VERSE = ['Dm', 'F', 'G', 'Bb', 'Dm', 'F', 'G', 'A']

const clean = (text: string) => line(DROP_D, text, { shapes: SHAPES })
const riff = riffOn(DROP_D)
const bass = riffBass(BASS_DROP_D)
const quietBass = (text: string) => line(BASS_DROP_D, text)
const lead = (text: string, position = 5) => line(DROP_D, text, { position })

const wobble = (chords: string[]) =>
  each(chords, (chord) => `[${chord}] e:Rr e:3r e:2r e:1r e:3r e:2r e:3r e:4r`)
const wide = (fret: number) => `q.:P${fret}! e:P${fret} e:P${fret} e:P${fret} q:P${fret}!`
const CHORUS = `${wide(0)} | ${wide(3)} | ${wide(5)} | q.:P8! e:P8 q.:P10! e:P10`
const RIFF = `
  e:P0! e:P0 e:- s:P0 s:P0 e:P3! e:P5 e:P3 e:P1 | e:P0! e:P0 e:- s:P0 s:P0 q:P6!~ e:P5 e:P3`

const VERSE_TUNE = `
  <mp> q:- e:D4 e:F4 q:A4 e:G4 e:F4 | h:C5~ e:A4 e:G4 q:F4 | q:- e:D4 e:F4 q:G4 e:B4 e:A4 | h:F4~ h:D4 |
  q:- e:D4 e:F4 q:A4 e:G4 e:F4 | q:C5 e:D5 e:C5 h:A4~ | q:B4 e:A4 e:G4 q:D4 q:G4 | h:E4~ h:C#4/4`
const HOOK = `
  <f> h:D5! q:A4 q:D5 | h:C5~ q:A4 q:C5 | h:D5! q:B4 q:D5 | q:F5 e:E5 e:D5 h:C5~ |
  h:D5! q:A4 q:D5 | h:F5~ q:E5 q:C5 | h:D5! q:B4 q:G5 | q:F5 e:E5 e:D5 h:C5~`
const SOLO = `
  <f> {solo} q:D5^~ q:D5^ e:C5 e:A4 q:C5 | h:A4~ e:C5 e:D5 e:F5 e:D5 | q:G5c~ q:F5 e:D5 e:B4 q:D5 | h:F5~ h:E5~ |
  s:D5h s:C5 s:A4 s:C5 s:D5h s:C5 s:A4 s:C5 q:D5~ q:F5 | e:A5 e:G5 e:F5 e:C5 h:A4~ | {tremolo picking} q:B4z q:D5z q:G5z q:B4z | h:D5z h:E5z`

const loud = { dynamic: 'f' }
const soft = (more: DrumGrid = {}) =>
  drumBar(
    { hat: 'x.x. x.x. x.x. x.x.', stick: '.... x... .... x...', kick: 'x... ..x. ..x. ....', ...more },
    { dynamic: 'mp' },
  )
const hard = (more: DrumGrid = {}) =>
  drumBar(
    { open: 'x.x. x.x. x.x. x.x.', snare: '.... X... .... X...', kick: 'x..x ..x. x.x. ....', ...more },
    loud,
  )
const crashed = () => hard({ open: '..x. x.x. x.x. x.x.', crash: 'X... .... .... ....' })
const fill = () =>
  drumBar(
    { snare: 'X.xx X.xx .... XXXX', floor: '.... .... XxXx ....', kick: 'x... x... x... x...' },
    { dynamic: 'ff' },
  )
const verseDrums = [...times(7, [soft()]), fill()]
const chorusDrums = [crashed(), hard(), hard(), hard(), crashed(), hard(), hard(), fill()]

type Part = 'clean' | 'guitar1' | 'guitar2' | 'lead' | 'bass' | 'drums'

const TRACKS: Record<Part, PartTrack> = {
  clean: part('Clean Guitar (Drop D)', DROP_D, 27, 'purple', [112, 40, 30, 80]),
  guitar1: part('Guitar 1 (Drop D)', DROP_D, 30, 'green', [98, 12, 6]),
  guitar2: part('Guitar 2 (Drop D)', DROP_D, 29, 'orange', [98, 115, 6]),
  lead: part('Lead Guitar (Drop D)', DROP_D, 29, 'red', [112, 68, 30]),
  bass: part('Bass (Drop D)', BASS_DROP_D, 34, 'blue', [96, 63, 2]),
  drums: drumPart(60, 16),
}

const verse = {
  marker: 'Verse',
  bars: 8,
  parts: {
    clean: clean(`<mp> ${wobble(VERSE)}`),
    lead: lead(VERSE_TUNE),
    bass: quietBass(
      `<mp> ${['D2', 'F1', 'G1', 'Bb1', 'D2', 'F1', 'G1', 'A1'].map((root) => `q.:${root} e:${root} h:${root}`).join('|')}`,
    ),
    drums: verseDrums,
  },
}
const chorus = {
  marker: 'Chorus',
  bars: 8,
  parts: {
    guitar1: times(2, riff(CHORUS)),
    guitar2: times(2, riff(CHORUS)),
    lead: lead(HOOK, 10),
    bass: times(2, bass(CHORUS)),
    drums: chorusDrums,
  },
}
const riffs = (bars: number, both: boolean) => ({
  marker: 'Riff',
  bars,
  parts: {
    guitar1: times(bars / 2, riff(RIFF)),
    guitar2: times(bars / 2, riff(RIFF)),
    ...(both
      ? { lead: lead('<mf> w:- | w:- | w:- | w:- | w:D5z | h:D5z h:Ab4z | w:D5z | h:F5~ h:Eb5~', 10) }
      : {}),
    bass: times(bars / 2, bass(RIFF)),
    drums: [...times(bars - 1, [crashed()]), fill()],
  },
})

const SECTIONS: Section<Part>[] = [
  {
    marker: 'Intro',
    bars: 4,
    bpm: 112,
    parts: {
      clean: clean(`<mp> ${wobble(VERSE.slice(0, 4))}`),
      drums: [
        ...times(3, [drumBar({ hat: 'x... x... x... x...' }, { dynamic: 'p' })]),
        drumBar({ snare: '.... .... ..xx xxxx' }),
      ],
    },
  },
  verse,
  chorus,
  riffs(4, false),
  verse,
  chorus,
  riffs(8, true),
  {
    ...chorus,
    marker: 'Solo',
    parts: { ...chorus.parts, lead: lead(SOLO, 12) },
  },
  chorus,
  {
    marker: 'Ending',
    bars: 5,
    parts: {
      clean: clean(`w:- | w:- | <p> ${wobble(['Dm', 'Bb'])} | [Dm] w:Dr`),
      guitar1: riff(`${RIFF} | w:P0!r | w:- | w:-`),
      guitar2: riff(`${RIFF} | w:P0!r | w:- | w:-`),
      bass: bass(`${RIFF} | w:P0! | w:- | w:P0`),
      drums: [crashed(), fill(), lastHit(), drumBar({}), drumBar({})],
    },
  },
]

export function buildGrunge(): Arrangement {
  return arrange<Part>(
    { title: 'Basement Weather', subtitle: 'Grunge in D minor, drop D tuning' },
    { fifths: -1, minor: true },
    TRACKS,
    SECTIONS,
  )
}
