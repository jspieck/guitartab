import type { NoteLengthCode } from '../../types/tab'

/**
 * The jam styles as data (audit Big win 39). Every part is a step pattern over one bar: one
 * character per step, spaces only for reading. The step is a 16th in 4/4, 3/4 and 6/8 and an
 * eighth in 12/8 (so shuffles are straight eighths in 12/8, no triplets needed).
 *
 * Drums, one row per drum: `x` hit, `X` accented, `g` ghost note, anything else nothing.
 *
 * Bass: `R` the chord's bass note (the note after a slash), `5` fifth, `8` octave, `3` the
 * chord's third, `6` sixth, `7` the chord's seventh (minor seventh if it has none),
 * `A` a half step towards the next chord's root, `x` dead note, `-` hold, `.` rest.
 *
 * Guitar and keys: `D` strum down (whole chord), `U` strum up (top four strings), `X` muted
 * strum, `P` palm-muted power chord, `p` palm-muted root, `B` the chord's lowest string,
 * `A` the next string of an arpeggio, `T` the top three strings, `Q` lowest string plus the top
 * three, `F`/`S` boogie: root with fifth/sixth, palm muted, `C` keys chord (top four strings),
 * `-` hold, `.` rest. A chord change cuts a held note and strikes it again.
 *
 * `d` is a lighter strum down that stays on the low strings.
 *
 * A part may list several bars; they take turns while a chord lasts (walking up, then down).
 */

export type Meter = '4/4' | '3/4' | '6/8' | '12/8'

export interface MeterInfo {
  numerator: number
  denominator: number
  steps: number
  /** Length of one step. */
  step: NoteLengthCode
  /** Steps in one beat (a dotted quarter in 6/8 and 12/8). */
  beatSteps: number
}

export const METERS: Record<Meter, MeterInfo> = {
  '4/4': { numerator: 4, denominator: 4, steps: 16, step: 's', beatSteps: 4 },
  '3/4': { numerator: 3, denominator: 4, steps: 12, step: 's', beatSteps: 4 },
  '6/8': { numerator: 6, denominator: 8, steps: 12, step: 's', beatSteps: 6 },
  '12/8': { numerator: 12, denominator: 8, steps: 12, step: 'e', beatSteps: 3 },
}

export const DRUMS = {
  kick: 36,
  stick: 37,
  snare: 38,
  hat: 42,
  openHat: 46,
  crash: 49,
  ride: 51,
  tomHigh: 48,
  tomMid: 47,
  tomLow: 45,
} as const

export type DrumName = keyof typeof DRUMS
export type DrumPattern = Partial<Record<DrumName, string>>

export interface StylePatterns {
  drums: DrumPattern
  /** Rows that replace the drums' in every second bar: a drummer varies the kick, not the beat. */
  drumsTurn?: DrumPattern
  bass: string[]
  guitar: string[]
  keys: string[]
}

export type JamStyleId = 'rock' | 'ballad' | 'shuffle' | 'funk' | 'bossa' | 'metal' | 'blues'

export interface JamStyle {
  id: JamStyleId
  label: string
  description: string
  tempo: number
  /** Time signatures it has patterns for; the first is the default. */
  patterns: Partial<Record<Meter, StylePatterns>>
  guitar: { name: string; program: number; voicing: 'full' | 'power'; letRing?: boolean }
  bass: { program: number }
  keys: { name: string; program: number; on: boolean }
  /** Offers to fill in the 12-bar form. */
  twelveBar?: boolean
  /** A progression to start from when the field is empty. */
  example: string
}

/** Pattern helper: one bar or several taking turns. */
const bars = (...patterns: string[]) => patterns

export const JAM_STYLES: readonly JamStyle[] = [
  {
    id: 'rock',
    label: 'Rock',
    description: 'Eighth-note bass, power chords with palm mutes, backbeat on 2 and 4',
    tempo: 112,
    example: 'Am F C G',
    guitar: { name: 'Rhythm Guitar', program: 29, voicing: 'power' },
    bass: { program: 34 },
    keys: { name: 'Organ', program: 16, on: false },
    patterns: {
      '4/4': {
        drums: {
          kick: 'x... .... x.x. ....',
          snare: '.... X..g .g.. X...',
          hat: 'x.x. x.x. x.x. x.x.',
        },
        drumsTurn: {
          kick: 'x... ..x. x... ..x.',
          openHat: '.... .... .... ..x.',
          hat: 'x.x. x.x. x.x. x...',
        },
        bass: bars('R-R- R-R- R-R- R-A-', 'R-R- R-8- R-R- 5-A-'),
        guitar: bars('D--- P-P- D-P- P-P-', 'D--- P-P- P-D- P-P-'),
        keys: bars('C--- ---- ---- ----'),
      },
      '3/4': {
        drums: {
          kick: 'x... .... x...',
          snare: '.... X... ..g.',
          hat: 'x.x. x.x. x.x.',
        },
        drumsTurn: { kick: 'x... ..x. x...' },
        bass: bars('R-R- R-R- R-A-'),
        guitar: bars('D--- P-P- P-P-'),
        keys: bars('C--- ---- ----'),
      },
    },
  },
  {
    id: 'ballad',
    label: 'Pop ballad',
    description: 'Picked acoustic arpeggios, side-stick and warm pad, long bass notes',
    tempo: 72,
    example: 'C G Am F',
    guitar: { name: 'Acoustic Guitar', program: 25, voicing: 'full', letRing: true },
    bass: { program: 33 },
    keys: { name: 'Pad', program: 89, on: true },
    patterns: {
      '4/4': {
        drums: {
          kick: 'x... ..x. x... ....',
          stick: '.... x... .... x...',
          hat: 'x.x. x.x. x.x. x.x.',
        },
        drumsTurn: { kick: 'x... .... x.x. ....' },
        bass: bars('R--- ---- R--- 5-A-', 'R--- --5- 8--- 5-A-'),
        guitar: bars('Q-A- A-A- B-A- A-A-'),
        keys: bars('C--- ---- ---- ----'),
      },
      '3/4': {
        drums: {
          kick: 'x... .... ....',
          stick: '.... x... x...',
          hat: 'x.x. x.x. x.x.',
        },
        drumsTurn: { kick: 'x... .... ..x.' },
        bass: bars('R--- ---- 5---'),
        guitar: bars('Q-A- A-A- A-A-'),
        keys: bars('C--- ---- ----'),
      },
      '6/8': {
        drums: {
          kick: 'x..... ......',
          stick: '...... x.....',
          hat: 'x.x.x. x.x.x.',
        },
        drumsTurn: { kick: 'x..... ....x.' },
        bass: bars('R----- 5-----', 'R----- 5---A-'),
        guitar: bars('Q-A-A- B-A-A-'),
        keys: bars('C----- ------'),
      },
    },
  },
  {
    id: 'shuffle',
    label: 'Shuffle',
    description: 'Boogie rhythm guitar, shuffled hi-hat, bass on the root',
    tempo: 120,
    example: 'A7 D7 A7 E7',
    guitar: { name: 'Rhythm Guitar', program: 27, voicing: 'full' },
    bass: { program: 33 },
    keys: { name: 'Organ', program: 16, on: false },
    patterns: {
      '12/8': {
        drums: {
          kick: 'x.. ... x.. ...',
          snare: '..g X.. ..g X..',
          hat: 'x.x x.x x.x x.x',
        },
        drumsTurn: { kick: 'x.. ... x.. ..x' },
        bass: bars('R-R R-R 5-5 6-A', 'R-R R-R 5-5 6-5'),
        guitar: bars('F-F S-S F-F S-S'),
        keys: bars('C-- --- --- ---', '..C ... ..C ...'),
      },
    },
  },
  {
    id: 'funk',
    label: 'Funk',
    description: 'Sixteenth-note scratch guitar, syncopated bass, ghost notes on the snare',
    tempo: 100,
    example: 'Em7 A7',
    guitar: { name: 'Funk Guitar', program: 27, voicing: 'full' },
    bass: { program: 33 },
    keys: { name: 'Electric Piano', program: 4, on: true },
    patterns: {
      '4/4': {
        drums: {
          kick: 'x..x .... ..x. .x..',
          snare: '.... X..g .g.. X..g',
          hat: 'x.x. x.x. x.x. x...',
          openHat: '.... .... .... ..x.',
        },
        drumsTurn: { kick: 'x..x ..x. ..x. ....', snare: '.g.. X..g .g.g X...' },
        bass: bars('R..R ..8. R.x. 5.7.', 'R.xR ..8. .xR. 7.A.'),
        guitar: bars('T.XX T.XT X.XX T.XT', 'T.XX T.XX XTXX T.XT'),
        keys: bars('.... ..C. .... ..C.', '.... ..C. ...C ....'),
      },
    },
  },
  {
    id: 'bossa',
    label: 'Bossa nova',
    description: 'Nylon guitar with thumb bass, side-stick clave, root–fifth bass',
    tempo: 128,
    example: 'Am7 D7 Gmaj7 Cmaj7',
    guitar: { name: 'Nylon Guitar', program: 24, voicing: 'full' },
    bass: { program: 32 },
    keys: { name: 'Electric Piano', program: 4, on: false },
    patterns: {
      '4/4': {
        drums: {
          kick: 'x..x x..x x..x x..x',
          stick: 'x..x ..x. ..x. .x..',
          hat: 'x.x. x.x. x.x. x.x.',
        },
        bass: bars('R--- --5- 5--- --R-', 'R--- --5- 5--- --A-'),
        guitar: bars('Q--T B-T- Q-T- BT--', 'Q-T- B--T QT-- B-T-'),
        keys: bars('..C- ---- C--- ---.', '.... C--- ..C- ----'),
      },
    },
  },
  {
    id: 'metal',
    label: 'Metal',
    description: 'Galloping palm-muted power chords, double kick, bass locked to the guitar',
    tempo: 140,
    example: 'Em C D Em',
    guitar: { name: 'Distortion Guitar', program: 30, voicing: 'power' },
    bass: { program: 34 },
    keys: { name: 'Strings', program: 48, on: false },
    patterns: {
      '4/4': {
        drums: {
          kick: 'xxxx xxxx xxxx xxxx',
          snare: '.... x... .... x...',
          ride: 'x... x... x... x...',
        },
        // the double kick gallops with the guitar in between
        drumsTurn: { kick: 'x.xx x.xx x.xx x...', crash: '.... .... .... x...', ride: 'x... x... x... ....' },
        bass: bars('R-RR R-RR R-RR R-RR', 'R-RR R-RR R-RR R-A-'),
        guitar: bars('P-PP P-PP P-PP D---', 'P-PP P-PP D--- D---'),
        keys: bars('C--- ---- ---- ----'),
      },
    },
  },
  {
    id: 'blues',
    label: '12-bar blues',
    description: 'Slow blues in 12/8: walking bass, long–short strums, ride triplets',
    tempo: 66,
    example: '',
    twelveBar: true,
    guitar: { name: 'Rhythm Guitar', program: 27, voicing: 'full' },
    bass: { program: 33 },
    keys: { name: 'Organ', program: 16, on: true },
    patterns: {
      '12/8': {
        drums: {
          kick: 'x.. ... x.. ...',
          snare: '..g X.. .gg X..',
          ride: 'xxx xxx xxx xxx',
        },
        drumsTurn: { kick: 'x.. ..x x.. ...', snare: '..g X.. ..g X..' },
        bass: bars('R-- 3-- 5-- 6-A', '8-- 6-x 5-- 3-A'),
        guitar: bars('D-U d-U D-U d-U', 'D-- d-U D-U d-.'),
        keys: bars('C-- --- --- ---', 'C-- --- ..C ..C'),
      },
    },
  },
]

export function jamStyle(id: JamStyleId): JamStyle {
  const style = JAM_STYLES.find((candidate) => candidate.id === id)
  if (style == null) throw new Error(`Unknown jam style ${id}`)
  return style
}

/** The time signatures a style plays, its default first. */
export function styleMeters(style: JamStyle): Meter[] {
  return Object.keys(style.patterns) as Meter[]
}

/** A pattern without the spaces. */
export function steps(pattern: string): string {
  return pattern.replace(/\s/g, '')
}
