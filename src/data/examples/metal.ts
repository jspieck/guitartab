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
 * "Iron Meridian": metal in D minor, drop D tuning, 160 BPM, written for SereneTab. Galloping
 * riffs on two guitars, twin-guitar choruses, a half-time breakdown and a tapped solo.
 */

const DROP_D = [38, 45, 50, 55, 59, 64]
/** The bass is tuned down too, so it plays the guitar riffs at the same frets. */
const BASS_DROP_D = [26, 33, 38, 43]

const gtr = (text: string) => line(DROP_D, `<f> ${text}`, { position: 0 })
const lead = (text: string) => line(DROP_D, `<f> ${text}`, { position: 10 })
/** A riff on the bass: the lowest note of every chord, an octave down. */
const bass = (text: string) =>
  line(
    BASS_DROP_D,
    `<f> ${text.replace(/([A-G]b?)(\d)(?:\+[A-G][b#]?\d(?:\/\d)?)*/g, (_, name, octave) => `${name}${Number(octave) - 1}`)}`,
    { position: 0 },
  )

const GALLOP = 'e:D2p s:D2p s:D2p'
const RIFF = `
  ${GALLOP} ${GALLOP} e:F2+C3+F3! e:Eb2+Bb2+Eb3! s:D2p s:D2p e:D2p |
  ${GALLOP} ${GALLOP} @3 e:Ab2+Eb3! e:G2+D3! e:F2+C3! @0 e:Eb2+Bb2! |
  ${GALLOP} ${GALLOP} e:F2+C3+F3! e:Eb2+Bb2+Eb3! s:D2p s:D2p e:D2p |
  ${GALLOP} ${GALLOP} s:D3h s:Eb3h s:F3h s:Eb3 q:A2+E3!~`

const gallop = (root: string, chord: string) =>
  Array(3).fill(`e:${root}p s:${root}p s:${root}p`).join(' ') + ` q:${chord}!`
const VERSE = [
  gallop('D2', 'D2+A2+D3'),
  gallop('D2', 'F2+C3+F3'),
  gallop('F2', 'F2+C3+F3'),
  gallop('Eb2', 'Eb2+Bb2+Eb3'),
  gallop('D2', 'D2+A2+D3'),
  gallop('D2', 'F2+C3+F3'),
  gallop('Bb2', 'Bb2+F3'),
  gallop('A2', 'A2+E3'),
].join('|')

const ring = (chord: string, root: string) =>
  `q.:${chord}! e:${chord} s:${root}p s:${root}p s:${root}p s:${root}p q:${chord}`
const CHORUS = [
  ring('D2+A2+D3', 'D2'),
  ring('Bb2+F3', 'Bb2'),
  ring('F2+C3+F3', 'F2'),
  ring('C3+G3/4', 'C3'),
  ring('D2+A2+D3', 'D2'),
  ring('Bb2+F3', 'Bb2'),
  `@3 ${ring('G2+D3+G3', 'G2')} @0`,
  'h:A2+E3! q:A2+E3! q:A2+E3!',
].join('|')

const BREAKDOWN = `
  e:D2p! e:- s:D2p s:D2p e:- e:D2p e:- q:Eb2+Bb2+Eb3! |
  e:D2p! e:- s:D2p s:D2p e:- e:D2p e:D2p q:F2+C3+F3! |
  e:D2p! e:- s:D2p s:D2p e:- e:D2p e:- q:Eb2+Bb2+Eb3! |
  @3 e:Ab2+Eb3! e:- e:G2+D3! e:- @0 h:D2+A2+D3~`

const chorusLead = lead(`
  q:A4 e:F4 e:A4 q.:D5~ e:C5 | q:D5 e:C5h e:Bb4 h:F4~ |
  q:A4 e:F4 e:A4 q.:C5~ e:D5 | h.:E5~ q:- |
  q:F5! e:E5 e:D5 q.:A4~ e:D5 | q:D5 e:F5h e:E5 h:D5~ |
  e:Bb4 e:C5 e:D5 e:Bb4 q:G4 q:Bb4 | h:A4 h:C#5~`)
/** Thirds and fourths under the lead. */
const chorusTwin = lead(`
  @5 {twin guitars} q:F4 e:D4 e:F4 q.:A4~ e:A4 | q:Bb4 e:A4h e:G4 h:D4~ |
  q:F4 e:C4 e:F4 q.:A4~ e:Bb4 | h.:C5~ q:- |
  @10 q:D5! e:C5 e:A4 q.:F4~ e:A4 | q:Bb4 e:D5h e:C5 h:Bb4~ |
  @5 e:G4 e:A4 e:Bb4 e:G4 q:D4 q:G4 | h:E4 h:A4~`)

const verseLead = lead(`
  w:- | w:- | w:- | h:- e:Bb4 e:A4 q:G4~ |
  @5 q.:A4~ e:F4 h:D4~ | e:- e:D4 e:F4 e:G4 h:A4^~ | @10 q.:D5~ e:C5 q:Bb4 q:F4 | h:E4/4 h:A4z`)

/** One tapped triplet per beat: tap, pull off, hammer on. */
const tapped = (tap: string, low: string, high: string) => `e3:${tap}/1th e3:${low}/1h e3:${high}/1`
const solo = lead(`
  <ff> {solo} s:F5h s:D5 s:C5h s:A4 s:D5 s:C5h s:A4 s:G4 s:C5h s:A4 s:G4h s:F4 q:D5~ |
  q:C5^~ e:D5 e:F5 q:D5 e:C5h e:Bb4 |
  e3:E5h e3:D5 e3:C5 e3:D5 e3:C5 e3:G4 e3:E5h e3:D5 e3:C5 q:E5~ |
  @12 s:C#5 s:E5 s:G5h s:E5 s:C#5 s:E5 s:G5h s:E5 {tremolo picking} h:A5z |
  {tapping} ${Array(4)
    .fill(tapped('A5', 'D5', 'F5'))
    .join(' ')} |
  ${Array(4)
    .fill(tapped('Bb5', 'D5', 'F5'))
    .join(' ')} |
  ${Array(4)
    .fill(tapped('C6', 'E5', 'G5'))
    .join(' ')} |
  @12 e:E5 e:C#5 e:Bb4 e:A4 h:C#5~`)
const SOLO_RIFF = [
  gallop('D2', 'D2+A2+D3'),
  gallop('Bb2', 'Bb2+F3'),
  gallop('C3', 'C3+G3/4'),
  gallop('A2', 'A2+E3'),
].join('|')
const soloRhythm = `${SOLO_RIFF} | ${SOLO_RIFF}`

const loud = { dynamic: 'f' }
const thrash = (more: DrumGrid = {}) =>
  drumBar(
    { hat: 'x.x. x.x. x.x. x.x.', snare: '.... X... .... X...', kick: 'x.xx x.xx x.xx x.xx', ...more },
    loud,
  )
const thrashCrash = () => thrash({ hat: '..x. x.x. x.x. x.x.', crash: 'X... .... .... ....' })
const doubleKick = (crash = false) =>
  drumBar(
    {
      ride: crash ? '.... x... x... x...' : 'x... x... x... x...',
      crash: crash ? 'X... .... .... ....' : '.',
      snare: '.... X... .... X...',
      kick: 'xxxx xxxx xxxx xxxx',
    },
    loud,
  )
const halfTime = () =>
  drumBar(
    { china: 'X... x... x... x...', snare: '.... .... X... ....', kick: 'x... xx.. x... x...' },
    { dynamic: 'ff' },
  )
const fill = () =>
  drumBar(
    {
      snare: 'XxxX .... .... XX..',
      tomHigh: '.... XxxX .... ....',
      tomLow: '.... .... XxxX ....',
      floor: '.... .... .... ..XX',
      kick: 'x... x... x... x...',
    },
    { dynamic: 'ff' },
  )
const end = () => drumBar({ crash: 'X... .... .... ....', kick: 'x... .... .... ....' }, { dynamic: 'ff' })
const riffDrums = [thrashCrash(), thrash(), thrash(), fill()]
const chorusDrums = [
  doubleKick(true),
  doubleKick(),
  doubleKick(),
  doubleKick(),
  doubleKick(true),
  doubleKick(),
  doubleKick(),
  fill(),
]

type Part = 'guitar1' | 'guitar2' | 'lead' | 'bass' | 'drums'
const chorus = {
  marker: 'Chorus',
  bars: 8,
  parts: {
    guitar1: gtr(CHORUS),
    guitar2: chorusTwin,
    lead: chorusLead,
    bass: bass(CHORUS),
    drums: chorusDrums,
  },
}

const mix = { volume: 100, reverb: 6 }
const riff = gtr(RIFF)

const TRACKS: Record<Part, PartTrack> = {
  guitar1: {
    name: 'Guitar 1 (Drop D)',
    strings: DROP_D,
    program: 30,
    color: COLORS.green,
    mix: { ...mix, balance: 14 },
  },
  guitar2: {
    name: 'Guitar 2 (Drop D)',
    strings: DROP_D,
    program: 30,
    color: COLORS.orange,
    mix: { ...mix, balance: 113 },
  },
  lead: {
    name: 'Lead Guitar',
    strings: DROP_D,
    program: 30,
    color: COLORS.red,
    mix: { volume: 110, balance: 63, reverb: 34 },
  },
  bass: {
    name: 'Bass (Drop D)',
    strings: BASS_DROP_D,
    program: 34,
    color: COLORS.blue,
    mix: { volume: 92, balance: 63 },
  },
  drums: {
    name: 'Drums',
    strings: DRUM_STRINGS,
    program: 0,
    drums: true,
    color: COLORS.grey,
    mix: { volume: 56, balance: 63, reverb: 12 },
  },
}

const SECTIONS: Section<Part>[] = [
  {
    marker: 'Intro',
    bars: 4,
    bpm: 160,
    parts: {
      guitar1: gtr('w:D2+A2+D3! | w:Eb2+Bb2+Eb3! | w:F2+C3+F3! | h:Eb2+Bb2+Eb3! h:A2+E3!'),
      guitar2: gtr('w:D2+A2+D3! | w:Eb2+Bb2+Eb3! | w:F2+C3+F3! | h:Eb2+Bb2+Eb3! h:A2+E3!'),
      lead: lead('w:- | w:- | {volume swell} w:A4<~ | h:Bb4~ h:A4~'),
      bass: bass('w:D2! | w:Eb2! | w:F2! | h:Eb2! h:A2!'),
      drums: [
        drumBar(
          { crash: 'X... .... .... ....', kick: 'x... .... x... ....', floor: '.... x... .... x...' },
          loud,
        ),
        drumBar(
          { crash: 'X... .... .... ....', kick: 'x... .... x... ....', floor: '.... x... .... x.x.' },
          loud,
        ),
        drumBar(
          { crash: 'X... .... .... ....', kick: 'x... .... x... ....', floor: '.... x... .... x...' },
          loud,
        ),
        fill(),
      ],
    },
  },
  {
    marker: 'Riff',
    bars: 8,
    parts: {
      guitar1: times(2, riff),
      guitar2: [...gtr('w:- | w:- | w:- | w:-'), ...riff],
      bass: times(2, bass(RIFF)),
      drums: times(2, riffDrums),
    },
  },
  {
    marker: 'Verse',
    bars: 8,
    parts: {
      guitar1: gtr(VERSE),
      guitar2: gtr(VERSE),
      lead: verseLead,
      bass: bass(VERSE),
      drums: [thrashCrash(), thrash(), thrash(), thrash(), thrashCrash(), thrash(), thrash(), fill()],
    },
  },
  chorus,
  {
    marker: 'Riff',
    bars: 4,
    parts: { guitar1: riff, guitar2: riff, bass: bass(RIFF), drums: riffDrums },
  },
  {
    marker: 'Breakdown',
    bars: 8,
    parts: {
      guitar1: times(2, gtr(BREAKDOWN)),
      guitar2: times(2, gtr(BREAKDOWN)),
      lead: lead('w:- | w:- | w:- | w:- | h:D5~ h:Eb5~ | w:D5~ | h:F5~ h:Eb5~ | {whammy dip} w:D5~w'),
      bass: times(2, bass(BREAKDOWN)),
      drums: [...times(7, [halfTime()]), fill()],
    },
  },
  {
    marker: 'Solo',
    bars: 8,
    parts: {
      guitar1: gtr(soloRhythm),
      guitar2: gtr(soloRhythm),
      lead: solo,
      bass: bass(soloRhythm),
      drums: [
        thrashCrash(),
        thrash(),
        thrash(),
        thrash(),
        doubleKick(true),
        doubleKick(),
        doubleKick(),
        fill(),
      ],
    },
  },
  chorus,
  {
    marker: 'Outro',
    bars: 9,
    parts: {
      guitar1: [...times(2, riff), ...gtr('w:D2+A2+D3r!~')],
      guitar2: [...times(2, riff), ...gtr('w:D2+A2+D3r!~')],
      lead: lead(
        'w:- | w:- | w:- | w:- | q.:D5~ e:C5 h:A4~ | h:C5^~ h:Bb4~ | q.:D5~ e:F5 h:A5/1~ | h:F5~ h:E5~ | w:D5r~',
      ),
      bass: [...times(2, bass(RIFF)), ...bass('w:D2r!')],
      drums: [...times(2, riffDrums), end()],
    },
  },
]

export function buildMetal(): Arrangement {
  return arrange<Part>(
    { title: 'Iron Meridian', subtitle: 'Metal in D minor, drop D tuning' },
    { fifths: -1, minor: true },
    TRACKS,
    SECTIONS,
  )
}
