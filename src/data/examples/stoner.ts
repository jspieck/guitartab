import { GUITAR } from '../songBuilder'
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
import { drumPart, lastHit, part } from './parts'
import { riffBass, riffOn } from './heavy'

/**
 * "Dune Engine": stoner rock in C minor, drop C tuning, 92 BPM, written for SereneTab. A heavy
 * swinging riff with bass and organ on it, a wide chorus, a solo and eight slow bars.
 *
 *   Chorus  | Ab | Bb | Cm | Cm |
 */

const DROP_C = [36, 43, 48, 53, 57, 62]
const BASS_DROP_C = [24, 31, 36, 41]

const riff = riffOn(DROP_C)
const bass = riffBass(BASS_DROP_C)
const lead = (text: string, position = 10) => line(DROP_C, `<f> ${text}`, { position })
const organ = (text: string) => line(GUITAR, text)

const GROOVE = 'e.:P0! s:N0 e:N3 e:N5'
const RIFF = `
  ${GROOVE} e:P0! e:N3 s:N5 s:N6 e:N5 | ${GROOVE} q:P10! e:P8 e:P3 |
  ${GROOVE} e:P0! e:N3 s:N5 s:N6 e:N5 | q:P3! q:P5! h:P0!~`
const VERSE_RIFF = `
  e.:N0 s:N0 e:N3 e:N5 h:- | e.:N0 s:N0 e:N3 e:N5 q:- e:N3 e:N0 | e.:N0 s:N0 e:N3 e:N5 h:- | q:N8 q:N10 h:N0`
const wide = (fret: number) => `q.:P${fret}! e:P${fret} e.:P${fret} s:P${fret} q:P${fret}`
const CHORUS = `${wide(8)} | ${wide(10)} | ${wide(0)} | e:P0! e:P0 e:N3 e:N5 q:P6! q:P5!`
const SLOW = `
  h.:P0!~ q:P1! | h:P0! q:P6! q:P5! | h.:P0!~ q:P1! | h:P3! h:P1!`

const VERSE_TUNE = `
  @5 q.:G4 e:F4 q:Eb4 q:C4 | h:Eb4~ e:F4 e:Eb4 q:C4 | q.:G4 e:Bb4 q:G4 q:F4 | h.:G4~ q:- |
  q.:C5 e:Bb4 q:G4 q:F4 | q:Eb4 q:F4 h:G4~ | q:Bb4 e:G4 e:F4 q:Eb4 q:F4 | h.:C4~ q:-`
const HOOK = `
  @12 h:C5! q:Eb5 q:C5 | h:D5! q:F5 q:D5 | h:Eb5! q:D5 q:C5 | h:G4~ h:- |
  h:C5! q:Eb5 q:C5 | h:D5! q:F5 q:G5 | h.:G5~ q:F5 | h:Eb5 q:Db5 q:C5`
const SOLO = `
  @10 {solo} q:F5^~ e:Eb5 e:C5 q:Bb4 q:C5~ | e:C5 e:Eb5h e:F5 e:Eb5 e:C5 e:Bb4 q:G4~ |
  e3:Eb5 e3:F5h e3:Eb5 e3:C5 e3:Eb5h e3:C5 e3:Bb4 e3:C5h e3:Bb4 q:G4 | h:F5^~ q:F5 q:Eb5 |
  s:C5h s:Bb4 s:G4 s:Bb4 s:C5h s:Bb4 s:G4 s:Bb4 q:C5~ q:Eb5 | @12 q.:G5~ e:F5 q:Eb5 q:C5 |
  e:Eb5 e:F5 e:Gb5 e:F5 e:Eb5 e:C5 e:Bb4 e:G4 | h.:C5^~ q:-`

const loud = { dynamic: 'f' }
const heavyBeat = (more: DrumGrid = {}) =>
  drumBar(
    { open: 'x... x... x... x...', snare: '.... X... .... X..o', kick: 'x..x .... x.x. ..x.', ...more },
    loud,
  )
const crashed = () => heavyBeat({ crash: 'X... .... .... ....', open: '.... x... x... x...' })
const sparse = (more: DrumGrid = {}) =>
  drumBar(
    { hat: 'x.x. x.x. x.x. x.x.', snare: '.... X... .... X...', kick: 'x..x .... x... ....', ...more },
    { dynamic: 'mf' },
  )
const fill = () =>
  drumBar(
    {
      snare: 'X.xX .... X.xx ....',
      tomHigh: '.... X.xX .... ....',
      floor: '.... .... .... XXXX',
      kick: 'x... x... x... x...',
    },
    { dynamic: 'ff' },
  )
const slow = () =>
  drumBar(
    { crash: 'X... .... .... X...', snare: '.... .... X... ....', kick: 'x... ..x. .... x...' },
    { dynamic: 'ff' },
  )
const four = [crashed(), heavyBeat(), heavyBeat(), fill()]

type Part = 'guitar1' | 'guitar2' | 'lead' | 'organ' | 'bass' | 'drums'

const TRACKS: Record<Part, PartTrack> = {
  guitar1: part('Guitar 1 (Drop C)', DROP_C, 30, 'green', [98, 14, 10]),
  guitar2: part('Guitar 2 (Drop C)', DROP_C, 29, 'orange', [98, 113, 10]),
  lead: part('Lead Guitar (Drop C)', DROP_C, 29, 'red', [114, 66, 40]),
  organ: part('Organ', GUITAR, 18, 'purple', [56, 84, 30]),
  bass: part('Bass (Drop C)', BASS_DROP_C, 34, 'blue', [104, 63, 4]),
  drums: drumPart(62, 20),
}

const riffs = (bars: number) => ({
  marker: 'Riff',
  bars,
  parts: {
    guitar1: times(bars / 4, riff(RIFF)),
    guitar2: times(bars / 4, riff(RIFF)),
    organ: times(bars / 4, organ('<mp> w:C4+Eb4 | w:C4+Eb4 | w:C4+Eb4 | h:Bb3+Eb4 h:C4+G4')),
    bass: times(bars / 4, bass(RIFF)),
    drums: times(bars / 4, four),
  },
})
const verse = {
  marker: 'Verse',
  bars: 8,
  parts: {
    guitar1: times(2, riff(VERSE_RIFF)),
    lead: lead(VERSE_TUNE),
    bass: times(2, bass(VERSE_RIFF)),
    drums: [...times(7, [sparse()]), fill()],
  },
}
const chorus = {
  marker: 'Chorus',
  bars: 8,
  parts: {
    guitar1: times(2, riff(CHORUS)),
    guitar2: times(2, riff(CHORUS)),
    lead: lead(HOOK),
    organ: times(2, organ('<mf> w:C4+Eb4+Ab4 | w:D4+F4+Bb4 | w:Eb4+G4 | h:C4+Eb4 q:Db4+Gb4 q:C4+F4')),
    bass: times(2, bass(CHORUS)),
    drums: times(2, four),
  },
}

const SECTIONS: Section<Part>[] = [
  {
    marker: 'Intro',
    bars: 4,
    bpm: 92,
    parts: { guitar1: riff(RIFF), drums: [...times(3, [drumBar({ hat: 'x... x... x... x...' })]), fill()] },
  },
  riffs(4),
  verse,
  chorus,
  riffs(4),
  {
    marker: 'Solo',
    bars: 8,
    parts: {
      guitar1: times(2, riff(RIFF)),
      guitar2: times(2, riff(RIFF)),
      lead: lead(SOLO),
      bass: times(2, bass(RIFF)),
      drums: times(2, four),
    },
  },
  {
    marker: 'Slow and heavy',
    bars: 8,
    bpm: 72,
    parts: {
      guitar1: times(2, riff(SLOW)),
      guitar2: times(2, riff(SLOW)),
      lead: lead('w:- | w:- | w:- | w:- | @12 h.:C5~ q:Db5 | h:C5~ q:Gb5 q:F5 | h.:G5~ q:F5 | h:Eb5~ h:Db5~'),
      organ: organ(
        '<mf> h.:C4+G4 q:Db4+Ab4 | h:C4+G4 q:Db4+Gb4 q:C4+F4 | h.:C4+G4 q:Db4+Ab4 | h:Bb3+Eb4 h:Db4+F4 | h.:C4+G4 q:Db4+Ab4 | h:C4+G4 q:Db4+Gb4 q:C4+F4 | h.:C4+G4 q:Db4+Ab4 | h:Bb3+Eb4 h:Db4+F4',
      ),
      bass: times(2, bass(SLOW)),
      drums: [...times(7, [slow()]), fill()],
    },
  },
  { ...chorus, bpm: 92 },
  {
    marker: 'Ending',
    bars: 5,
    parts: {
      guitar1: riff(`${RIFF} | w:P0!r`),
      guitar2: riff(`${RIFF} | w:P0!r`),
      lead: lead('w:- | w:- | @10 q:F5^~ e:Eb5 e:C5 q:Bb4 q:C5~ | q:Bb4 q:F5 h:C5~ | w:C5~'),
      organ: organ('<mf> w:C4+Eb4 | w:C4+Eb4 | w:C4+Eb4 | h:Bb3+Eb4 h:C4+G4 | w:C4+G4'),
      bass: bass(`${RIFF} | w:P0!`),
      drums: [...four, lastHit('ff')],
    },
  },
]

export function buildStoner(): Arrangement {
  return arrange<Part>(
    { title: 'Dune Engine', subtitle: 'Stoner rock in C minor, drop C tuning' },
    { fifths: -3, minor: true },
    TRACKS,
    SECTIONS,
  )
}
