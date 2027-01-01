import { describe, expect, it } from 'vitest'
import { addFill, beatSteps, drumBar, fillBar, patternBar } from '../src/data/grooves/bars'
import {
  type DrumRows,
  GENRES,
  type Groove,
  grooveMeters,
  type GroovePattern,
  type MeterName,
  parseMeter,
  steps,
} from '../src/data/grooves/format'
import { filterGrooves, GROOVES } from '../src/data/grooves'
import {
  DEFAULT_FILL_OPTIONS,
  type FillOptions,
  grooveSource,
  handsOn,
  planDrums,
  type SongBar,
} from '../src/data/grooves/plan'
import { GRID_STEPS, stepFitsBar } from '../src/utils/drumGrid'
import { GM_DRUMS } from '../src/utils/drumMap'

/** The groove library's data and its pure functions (Big win 52). */

const all = GROOVES.flatMap((groove) =>
  grooveMeters(groove).map((meter) => ({
    name: `${groove.id} ${meter}`,
    groove,
    meter,
    pattern: groove.patterns[meter] as Required<GroovePattern>,
  })),
)
const barTicks = (meter: MeterName) => (parseMeter(meter).numerator * 64) / parseMeter(meter).denominator
const wholeBars = (pattern: Required<GroovePattern>): [string, DrumRows][] => [
  ['main', pattern.main],
  ['variation', { ...pattern.main, ...pattern.variation }],
  ['small fill', { ...pattern.main, ...pattern.fills[0] }],
  ['big fill', { ...pattern.main, ...pattern.fills[1] }],
  ['intro', pattern.intro],
  ['ending', pattern.ending],
]
const text = (bar: ReturnType<typeof drumBar> | null) =>
  bar?.map((hits) => [...hits].map(([drum, strength]) => `${drum}${strength[0]}`).join('+')).join(' ')
const songOf = (count: number, edit: Partial<Record<number, Partial<SongBar>>> = {}): SongBar[] =>
  Array.from({ length: count }, (_, i) => ({ meter: '4/4', sectionStart: false, bpm: 120, ...edit[i] }))

describe('the groove library', () => {
  it('has about forty grooves, some in every genre, with unique names', () => {
    expect(GROOVES.length).toBeGreaterThanOrEqual(40)
    for (const genre of GENRES)
      expect(
        GROOVES.some((groove) => groove.genre === genre),
        genre,
      ).toBe(true)
    expect(new Set(GROOVES.map((groove) => groove.id)).size).toBe(GROOVES.length)
    expect(new Set(GROOVES.map((groove) => groove.name)).size).toBe(GROOVES.length)
  })

  it.each(all)('$name: every part is written, fits the bar and can be played', ({ meter, pattern }) => {
    const stepCounts = new Set<number>()
    for (const [part, rows] of wholeBars(pattern)) {
      const lengths = new Set(
        Object.values(rows)
          .map((row) => steps(row).length)
          .filter((n) => n > 1),
      )
      expect(lengths.size, `${part}: rows of one length`).toBe(1)
      const bar = drumBar(rows)
      stepCounts.add(bar.length)
      const stepTicks = barTicks(meter) / bar.length
      const known = Object.values(GRID_STEPS).some((step) => Math.abs(step - stepTicks) < 1e-6)
      expect(known && stepFitsBar(stepTicks, barTicks(meter)), `${part}: ${bar.length} steps`).toBe(true)
      expect(
        bar.some((hits) => hits.size > 0),
        `${part}: has hits`,
      ).toBe(true)
      bar.forEach((hits, step) => {
        expect(handsOn(hits), `${part}, step ${step + 1}: two hands`).toBeLessThanOrEqual(2)
        for (const drum of hits.keys()) expect(GM_DRUMS).toContain(drum)
      })
    }
    const [main, variation, small, big] = wholeBars(pattern).map(([, rows]) => text(drumBar(rows)))
    expect(new Set([main, variation, small, big]).size, 'four different bars').toBe(4)
  })

  it('filters by genre, feel, time signature and energy', () => {
    const any = { genre: '', feel: '', meter: '', energy: 0 } as const
    expect(filterGrooves(GROOVES, any)).toHaveLength(GROOVES.length)
    const metal = filterGrooves(GROOVES, { ...any, genre: 'Metal' })
    expect(metal.length).toBeGreaterThan(0)
    expect(metal.every((groove) => groove.genre === 'Metal')).toBe(true)
    const waltzes = filterGrooves(GROOVES, { ...any, meter: '3/4' })
    expect(waltzes.length).toBeGreaterThan(0)
    expect(waltzes.every((groove) => groove.patterns['3/4'] != null)).toBe(true)
    const quietShuffles = filterGrooves(GROOVES, { ...any, feel: 'shuffle', energy: 1 })
    expect(quietShuffles.every((groove) => groove.feel === 'shuffle' && groove.energy === 1)).toBe(true)
  })
})

describe('pattern rows', () => {
  it('reject rows of different lengths, unknown signs and unknown drums', () => {
    expect(() => drumBar({ kick: 'x...', snare: 'x..' })).toThrow('steps')
    expect(() => drumBar({ kick: 'x.o.' })).toThrow('Not a drum hit')
    expect(() => drumBar({ spoon: 'x...' } as never)).toThrow('Not a drum: spoon')
  })

  it('a silent row takes a drum out, a number names any drum', () => {
    expect(text(drumBar({ kick: '.', '60': 'xX.g' }))).toBe('60n 60a  60g')
  })

  it('beats are dotted in compound time', () => {
    expect(beatSteps('4/4', 16)).toBe(4)
    expect(beatSteps('12/8', 12)).toBe(3)
    expect(beatSteps('6/8', 12)).toBe(6)
    expect(beatSteps('3/8', 6)).toBe(4)
    expect(beatSteps('7/8', 14)).toBe(4)
  })

  it('makes fills for patterns without their own', () => {
    const mine: GroovePattern = { phrase: [{ kick: 'x...x...x...x...' }, { snare: 'x...x...x...x...' }] }
    for (const size of ['small', 'big'] as const) {
      const bar = fillBar(mine, size, '4/4', 1)
      expect(bar).toHaveLength(16)
      expect(bar[0].has(38)).toBe(true)
      expect(bar.slice(8).some((hits) => hits.has(48))).toBe(true)
    }
    expect(text(patternBar(mine, 3))).toBe(text(drumBar(mine.phrase![1])))
    const odd = drumBar({ kick: 'x.x.x.x.x.' })
    addFill(odd, 'big', beatSteps('5/16', 10), false)
    expect(odd).toHaveLength(10)
  })
})

describe('a groove over a song', () => {
  const rock = GROOVES.find((groove) => groove.id === 'rock-eighths')!
  const plan = (bars: SongBar[], options: Partial<FillOptions> = {}, groove: Groove = rock) =>
    planDrums(grooveSource(groove), bars, { ...DEFAULT_FILL_OPTIONS, crash: false, ...options })
  const rows = rock.patterns['4/4']!
  const [main, variation, small, big] = wholeBars(rows).map(([, one]) => text(drumBar(one)))

  it('main and variation take turns, fills end the phrases, the last one big', () => {
    expect(plan(songOf(8)).map(text)).toEqual([main, variation, main, small, main, variation, main, big])
    expect(plan(songOf(8), { fillEvery: 8 }).map(text)[3]).toBe(variation)
    expect(plan(songOf(8), { fillEvery: 0 }).map(text)[7]).toBe(variation)
  })

  it('a section starts the phrase again, with a crash', () => {
    const bars = songOf(10, { 6: { sectionStart: true } })
    const made = plan(bars, { crash: true })
    const crashes = made.flatMap((bar, i) => (bar![0].has(49) ? [i] : []))
    expect(crashes).toEqual([0, 6])
    expect(text(plan(bars)[6])).toBe(main)
    expect(text(plan(bars)[9])).toBe(big)
  })

  it('leaves bars in time signatures without a pattern alone', () => {
    const made = plan(songOf(4, { 1: { meter: '7/8' }, 2: { meter: '3/4' } }))
    expect(made[1]).toBeNull()
    expect(made[2]).toHaveLength(12)
  })

  it('intro first, ending last', () => {
    const made = plan(songOf(6), { intro: true, ending: true })
    expect(text(made[0])).toBe(text(drumBar(rows.intro)))
    expect(text(made[5])).toBe(text(drumBar(rows.ending)))
  })

  it.each(all)('$name: sparse plays less, busy more, hands move; always playable', ({ groove, meter }) => {
    const bars = songOf(8).map((bar) => ({ ...bar, meter, bpm: groove.tempo }))
    const count = (options: Partial<FillOptions>) => {
      const made = plan(bars, { crash: true, ...options }, groove)
      for (const bar of made)
        bar!.forEach((hits) => expect(handsOn(hits), JSON.stringify(options)).toBeLessThanOrEqual(2))
      return made.flatMap((bar) => bar!.flatMap((hits) => [...hits.keys()])).length
    }
    const written = count({})
    expect(count({ density: 'sparse' })).toBeLessThanOrEqual(written)
    expect(count({ density: 'busy' })).toBeGreaterThanOrEqual(written)
    for (const hands of ['hat', 'ride', 'toms'] as const) count({ hands, density: 'busy' })
  })

  it('the same input gives the same drums', () => {
    const options = { density: 'busy', hands: 'ride', crash: true } as const
    expect(plan(songOf(32), options).map(text)).toEqual(plan(songOf(32), options).map(text))
  })
})
