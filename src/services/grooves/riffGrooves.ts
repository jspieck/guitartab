import { toRaw } from 'vue'
import { addFill, beatSteps, type DrumBar, endingBar } from '../../data/grooves/bars'
import { KIT, type MeterName, meterName, parseMeter } from '../../data/grooves/format'
import type { DrumSource } from '../../data/grooves/plan'
import Song from '../../stores/song'
import type { HitStrength } from '../../utils/drumGrid'
import { isDrumTrack } from '../drumMixer'
import type { BarRange } from './fillCommands'
import type { DrumOffer } from './offers'
import { analyseRiff, type Riff, type RiffBar } from './riffAnalysis'

/**
 * Drums for a riff (Big win 52): three grooves written for one guitar part, bar by bar. One puts
 * the kick on everything that stands out in the riff, one keeps a steady backbeat and takes only a
 * few of its accents, one plays half-time. All three are rules over `analyseRiff`.
 */

type RiffStyle = 'locked' | 'backbeat' | 'half-time'

/** Closer kicks than this are a roll, not a beat (seconds). */
const FASTEST_KICK = 0.055

/** Steps of the beats (dotted quarters in 6/8 and 12/8); in 7/8 or 5/16 the last one is shorter. */
function beatsOf({ meter, weights }: RiffBar): number[] {
  const beat = beatSteps(meter, weights.length)
  return Array.from({ length: Math.ceil(weights.length / beat - 1e-6) }, (_, i) => Math.round(i * beat))
}

/** Where the snare falls: every second beat, or once in the middle of the bar (half-time). */
function snareSteps(bar: RiffBar, halfTime: boolean): number[] {
  const beats = beatsOf(bar)
  if (beats.length < 2) return []
  if (halfTime) return [beats[beats.length >= 3 ? Math.floor(beats.length / 2 + 0.5) : 1]]
  return beats.filter((_, i) => i % 2 === 1)
}

/** Where the right hand plays: eighths, or long–short over triplets; `wide`: the beats only. */
function timeSteps(bar: RiffBar, wide: boolean): number[] {
  const all = bar.weights.map((_, step) => step)
  if (wide) return beatsOf(bar)
  const eighth = 8 / bar.stepTicks
  if (Number.isInteger(eighth)) return all.filter((step) => step % eighth === 0)
  return all.filter((step) => step % 3 !== 1)
}

function kickSteps(bar: RiffBar, accents: readonly boolean[], style: RiffStyle, snares: readonly number[]) {
  const beats = beatsOf(bar)
  const steps = bar.weights.map((_, step) => step)
  const riff = steps.filter((step) => accents[step] && !snares.includes(step))
  // the riff rests: the kick holds the form
  const plain = beats.filter((_, i) => i % 2 === 0 && !snares.includes(beats[i]))
  if (riff.length === 0) return style === 'half-time' ? [0] : plain
  if (style === 'locked') return riff
  const heaviest = [...riff].sort((a, b) => bar.weights[b] - bar.weights[a] || a - b)
  const base = style === 'half-time' ? [0] : plain
  const free = heaviest.filter((step) => !base.includes(step) && !snares.includes(step + 1))
  return [...base, ...free.slice(0, style === 'half-time' ? 3 : 2)]
}

function drumsFor(riff: Riff, index: number, style: RiffStyle, bpm: number): DrumBar | null {
  const bar = riff.bars[index]
  if (bar == null) return null
  const accents = riff.accents[index]
  const made: DrumBar = bar.weights.map(() => new Map())
  const hit = (step: number, drum: number, strength: HitStrength = 'normal') => made[step].set(drum, strength)
  const snares = snareSteps(bar, style === 'half-time')
  for (const step of timeSteps(bar, style === 'half-time')) {
    if (style === 'half-time') hit(step, KIT.ride, step === 0 ? 'accent' : 'normal')
    else hit(step, KIT.hat)
  }
  if (style === 'locked') {
    // what stands out most opens the hi-hat with the kick
    const top = Math.max(...riff.bars.flatMap((one) => one.weights))
    const strong = bar.weights.map((weight, step) => (accents[step] && weight >= top - 0.05 ? step : -1))
    const count = strong.filter((step) => step >= 0).length
    if (count <= bar.weights.length / 4)
      for (const step of strong) {
        if (step < 0 || snares.includes(step)) continue
        made[step].delete(KIT.hat)
        hit(step, KIT.openHat, 'accent')
      }
  }
  for (const step of snares) hit(step, KIT.snare, 'accent')
  const stepSeconds = (bar.stepTicks / 16) * (60 / bpm)
  let last = -Infinity
  for (const step of kickSteps(bar, accents, style, snares).sort((a, b) => a - b)) {
    if ((step - last) * stepSeconds < FASTEST_KICK) continue
    hit(step, KIT.kick)
    last = step
  }
  return made
}

/** Steps of a bar without a riff to follow: sixteenths, in 5/32 thirty-seconds. */
function plainSteps(meter: MeterName): number {
  const { numerator, denominator } = parseMeter(meter)
  const sixteenths = (numerator * 16) / denominator
  return Number.isInteger(sixteenths) ? sixteenths : sixteenths * 2
}

/** The riff's drums as a source for the plan: every bar its own, fills over it. */
export function riffSource(riff: Riff, style: RiffStyle, bpm: number): DrumSource {
  return {
    bar: (index) => drumsFor(riff, index, style, bpm),
    fill: (size, index) => {
      const made = drumsFor(riff, index, style, bpm)
      const bar = riff.bars[index]
      if (made) addFill(made, size, beatSteps(bar.meter, made.length), bar.stepTicks <= 4)
      return made
    },
    intro: (meter) => {
      const bar: DrumBar = Array.from({ length: plainSteps(meter) }, () => new Map())
      const beat = Math.max(1, Math.round(beatSteps(meter, bar.length)))
      for (let step = 0; step < bar.length; step += beat) bar[step].set(KIT.hat, 'normal')
      return bar
    },
    ending: (meter) => endingBar(plainSteps(meter)),
  }
}

const STYLES: { style: RiffStyle; name: string; detail: string; about: string }[] = [
  {
    style: 'locked',
    name: 'Locked to the riff',
    detail: 'Kick on the accents',
    about: 'The kick plays what stands out in the riff, over a backbeat',
  },
  {
    style: 'backbeat',
    name: 'Steady backbeat',
    detail: 'Simple and solid',
    about: 'Kick and snare hold the beat and pick up the two strongest accents of each bar',
  },
  {
    style: 'half-time',
    name: 'Half-time',
    detail: 'Wide and heavy',
    about: 'One snare a bar, ride on the beats, the kick answers the riff',
  },
]

/** The three grooves for a part in these bars. */
export function riffOffers(riff: Riff, bpm: number): DrumOffer[] {
  return STYLES.map(({ style, name, detail, about }) => ({
    id: `riff-${style}`,
    name,
    detail,
    about,
    source: riffSource(riff, style, bpm),
    meters: null,
    followsSong: true,
  }))
}

/** The bars of a track, read for its riff. */
export function riffOf(trackId: number, { first, last }: BarRange): Riff {
  const metas = toRaw(Song.measureMeta)
  const bars = toRaw(Song.measures)[trackId] ?? []
  return analyseRiff(
    metas
      .slice(first, last + 1)
      .map((meta, i) => ({ meter: meterName(meta), voices: bars[first + i] ?? [] })),
  )
}

function hasNotesIn(trackId: number, { first, last }: BarRange): boolean {
  const bars = toRaw(Song.measures)[trackId]
  const beats = bars.slice(first, last + 1).flat(2)
  return beats.some((beat) => (beat.notes ?? []).some((note) => note != null))
}

/** The parts a drummer could follow in these bars: every track with notes but the drums. */
export function riffTracks(range: BarRange): { trackId: number; name: string }[] {
  return Song.tracks.flatMap((track, trackId) =>
    isDrumTrack(trackId) || !hasNotesIn(trackId, range) ? [] : [{ trackId, name: track.name }],
  )
}
