import {
  addCrash,
  beatSteps,
  type DrumBar,
  drumBar,
  endingBar,
  fillBar,
  patternBar,
  type StepHits,
} from './bars'
import { type Groove, type MeterName, parseMeter } from './format'

/**
 * A groove laid over the bars of a song: which bar gets the main pattern, its variation, a fill,
 * the intro or the ending, and how the options change them. Pure: bars in, drum hits out; the
 * same input always gives the same drums.
 */

export type Density = 'sparse' | 'written' | 'busy'
export type Hands = 'written' | 'hat' | 'ride' | 'toms'

export interface FillOptions {
  /** A fill at the end of every 4 or 8 bars of a section; 0: none. */
  fillEvery: 0 | 4 | 8
  /** A crash on the first bar of every section. */
  crash: boolean
  density: Density
  /** What keeps time: as the groove has it, or moved to the hi-hat, the ride or the floor tom. */
  hands: Hands
  /** The first bar is the groove's intro. */
  intro: boolean
  /** The last bar is the groove's ending. */
  ending: boolean
}

export const DEFAULT_FILL_OPTIONS: FillOptions = {
  fillEvery: 4,
  crash: true,
  density: 'written',
  hands: 'written',
  intro: false,
  ending: false,
}

/** A bar of the song that gets drums. */
export interface SongBar {
  meter: MeterName
  /** A section (marker) starts here. */
  sectionStart: boolean
  /** Quarters per minute, so that "busy" stays playable. */
  bpm: number
}

/**
 * Where the drums of a bar come from: a groove, or drums written for a riff. `index` is the bar's
 * place among the bars to fill, `inSection` its place since the section began. Null: nothing to
 * play in this time signature.
 */
export interface DrumSource {
  bar(index: number, inSection: number, meter: MeterName): DrumBar | null
  fill(size: 'small' | 'big', index: number, inSection: number, meter: MeterName): DrumBar | null
  intro(meter: MeterName): DrumBar | null
  ending(meter: MeterName): DrumBar | null
}

export function grooveSource(groove: Groove): DrumSource {
  const pattern = (meter: MeterName) => groove.patterns[meter] ?? null
  return {
    bar: (_index, inSection, meter) => {
      const found = pattern(meter)
      return found && patternBar(found, inSection)
    },
    fill: (size, _index, inSection, meter) => {
      const found = pattern(meter)
      return found && fillBar(found, size, meter, inSection)
    },
    intro: (meter) => {
      const found = pattern(meter)
      return found && (found.intro ? drumBar(found.intro) : patternBar(found, 0))
    },
    ending: (meter) => {
      const found = pattern(meter)
      return found && (found.ending ? drumBar(found.ending) : endingBar(patternBar(found, 0).length))
    },
  }
}

/** What a bar is in the plan. */
export type BarRole = 'groove' | 'small fill' | 'big fill' | 'intro' | 'ending'

/** The role of every bar and its place since its section began. */
export function planRoles(
  bars: readonly SongBar[],
  options: FillOptions,
): { role: BarRole; inSection: number }[] {
  let inSection = 0
  return bars.map((bar, index) => {
    inSection = index === 0 || bar.sectionStart ? 0 : inSection + 1
    const alone = bars.length === 1
    if (options.ending && index === bars.length - 1 && !alone) return { role: 'ending', inSection }
    if (options.intro && index === 0 && !alone) return { role: 'intro', inSection }
    const size = fillSize(bars, index, inSection, options)
    return { role: size ? `${size} fill` : 'groove', inSection }
  })
}

/** The drums of every bar; null where the source has nothing for the bar's time signature. */
export function planDrums(
  source: DrumSource,
  bars: readonly SongBar[],
  options: FillOptions,
): (DrumBar | null)[] {
  return planRoles(bars, options).map(({ role, inSection }, index) => {
    const { meter, bpm } = bars[index]
    // A whole bar of its own: the options that reshape the beat leave it alone.
    if (role === 'ending') return source.ending(meter)
    if (role === 'intro') return source.intro(meter)
    const made =
      role === 'groove'
        ? source.bar(index, inSection, meter)
        : source.fill(role === 'big fill' ? 'big' : 'small', index, inSection, meter)
    if (made == null) return null
    if (role === 'groove') thinOrThicken(made, meter, options.density, bpm)
    else if (options.density === 'sparse') dropGhosts(made)
    const afterIntro = options.intro && index === 1
    // before the hands move: the crash takes the place of the hi-hat or ride
    if (options.crash && (inSection === 0 || afterIntro)) addCrash(made)
    moveHands(made, options.hands)
    return made
  })
}

/** Big fills end a section and every second phrase, short ones the phrases between. */
function fillSize(
  bars: readonly SongBar[],
  index: number,
  inSection: number,
  { fillEvery }: FillOptions,
): 'small' | 'big' | null {
  if (fillEvery === 0) return null
  const position = inSection + 1
  const sectionEnds = bars[index + 1]?.sectionStart === true || index === bars.length - 1
  if (position % fillEvery !== 0) return null
  return sectionEnds || position % (2 * fillEvery) === 0 ? 'big' : 'small'
}

// ---------------------------------------------------------------------------
// Sparse and busy, hi-hat and ride and toms

const [KICK, SNARE, FLOOR_TOM, HAT, TOM_LOW, OPEN_HAT, RIDE, CHINA, BELL] = [
  36, 38, 43, 42, 45, 46, 51, 52, 53,
]
/** Drums that mark the time (the shaker and the tambourine too). */
const TIME_DRUMS = [HAT, OPEN_HAT, RIDE, CHINA, BELL, 54, 70]
/** Closer hits than this can't be played with one hand (seconds). */
const FASTEST_HAND = 0.1

function dropGhosts(bar: DrumBar): void {
  for (const hits of bar) for (const [drum, strength] of hits) if (strength === 'ghost') hits.delete(drum)
}

function thinOrThicken(bar: DrumBar, meter: MeterName, density: Density, bpm: number): void {
  if (density === 'written') return
  const beat = beatSteps(meter, bar.length)
  if (density === 'sparse') {
    dropGhosts(bar)
    // Time on the beats only.
    bar.forEach((hits, step) => {
      if (Number.isInteger(step / beat)) return
      for (const drum of TIME_DRUMS) hits.delete(drum)
    })
    return
  }
  thickenTime(bar, meter, bpm)
  addGhosts(bar, beat)
}

/** Twice as many hi-hat (or ride) hits, the added ones light, when a hand can still play them. */
function thickenTime(bar: DrumBar, meter: MeterName, bpm: number): void {
  const { numerator, denominator } = parseMeter(meter)
  const stepSeconds = ((numerator / denominator) * 4 * 60) / bpm / bar.length
  for (const drum of [HAT, RIDE]) {
    const played = bar.flatMap((hits, step) => (hits.has(drum) ? [step] : []))
    if (played.length < 2) continue
    const gaps = played.slice(1).map((step, i) => step - played[i])
    const gap = Math.min(...gaps)
    if (gap < 2 || gap % 2 !== 0 || (gap / 2) * stepSeconds < FASTEST_HAND) continue
    for (const step of played) {
      const between = step + gap / 2
      if (between < bar.length && !bar[between].has(OPEN_HAT) && handsOn(bar[between]) < 2)
        bar[between].set(drum, 'ghost')
    }
  }
}

/** A ghost note on the snare just before and after the loud ones, and a kick into the last beat. */
function addGhosts(bar: DrumBar, beat: number): void {
  const backbeats = bar.flatMap((hits, step) => {
    const snare = hits.get(SNARE)
    return snare != null && snare !== 'ghost' ? [step] : []
  })
  for (const step of backbeats) {
    for (const near of [step - 1, step + 3]) {
      const hits = bar[near]
      if (hits != null && !hits.has(SNARE) && !hits.has(KICK) && handsOn(hits) < 2) hits.set(SNARE, 'ghost')
    }
  }
  const pickup = bar[bar.length - Math.max(1, Math.round(beat / 2))]
  if (pickup != null && !pickup.has(KICK) && !pickup.has(SNARE)) pickup.set(KICK, 'normal')
}

/** Drums hit with the hands at a step (not the kick, the hi-hat pedal, claps or a tambourine). */
export function handsOn(hits: StepHits): number {
  return [...hits.keys()].filter((drum) => ![35, KICK, 44, 39, 54, 70].includes(drum)).length
}

const HANDS_TO: Record<Exclude<Hands, 'written'>, { from: readonly number[]; to: number; open: number }> = {
  hat: { from: [RIDE, CHINA, BELL], to: HAT, open: OPEN_HAT },
  ride: { from: [HAT, OPEN_HAT, CHINA], to: RIDE, open: BELL },
  toms: { from: [HAT, OPEN_HAT, RIDE, CHINA, BELL], to: FLOOR_TOM, open: TOM_LOW },
}

function moveHands(bar: DrumBar, hands: Hands): void {
  if (hands === 'written') return
  const { from, to, open } = HANDS_TO[hands]
  for (const hits of bar) {
    for (const drum of from) {
      const strength = hits.get(drum)
      if (strength == null) continue
      hits.delete(drum)
      // an open hi-hat stays a different colour: the bell, or a higher tom
      const target = drum === OPEN_HAT ? open : to
      if (!hits.has(target)) hits.set(target, strength)
    }
  }
}
