// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { drumBar, drumRows } from '../src/data/grooves/bars'
import { GROOVES } from '../src/data/grooves'
import { grooveMeters } from '../src/data/grooves/format'
import { DEFAULT_FILL_OPTIONS, grooveSource, planDrums } from '../src/data/grooves/plan'
import { loadMyGrooves, readGrooves, removeMyGroove, saveMyGroove } from '../src/services/grooves/myGrooves'
import { myGroovesState } from '../src/stores/myGroovesState'

/** "Save as my groove" (Big win 52): kept as text in this browser, checked when read back. */

const again = () => {
  Object.assign(myGroovesState, { loaded: false, grooves: [] })
  loadMyGrooves()
  return myGroovesState.grooves
}
const two = [
  drumBar({ kick: 'x...x...x...x...', '60': '..g...........X.' }),
  drumBar({ snare: '....X.......X...' }),
]

beforeEach(() => {
  localStorage.clear()
  Object.assign(myGroovesState, { loaded: false, grooves: [] })
})

describe('my grooves', () => {
  it('every library bar survives being written as rows and read again', () => {
    for (const groove of GROOVES)
      for (const meter of grooveMeters(groove)) {
        const bar = drumBar(groove.patterns[meter]!.main)
        const back = drumBar(drumRows(bar))
        expect(back.map((hits) => [...hits].sort())).toEqual(bar.map((hits) => [...hits].sort()))
      }
    expect(drumBar(drumRows(drumBar({ kick: '............' })))).toHaveLength(12)
  })

  it('saves, comes back on the next visit, and its bars take turns', () => {
    const saved = saveMyGroove('  Verse beat ', '4/4', two, 131.4)!
    expect(saved).toMatchObject({ name: 'Verse beat', genre: 'Mine', tempo: 131, feel: 'straight' })
    expect(again()).toEqual([saved])
    const bars = Array.from({ length: 4 }, () => ({ meter: '4/4' as const, sectionStart: false, bpm: 120 }))
    const options = { ...DEFAULT_FILL_OPTIONS, crash: false, fillEvery: 0 as const }
    const plan = planDrums(grooveSource(saved), bars, options)
    expect(plan).toEqual([two[0], two[1], two[0], two[1]])
    // it has no fills of its own: one is made
    expect(planDrums(grooveSource(saved), bars, { ...options, fillEvery: 4 })[3]).not.toEqual(two[1])
  })

  it('the same name replaces, another is added; deleting can be taken back', () => {
    saveMyGroove('A', '4/4', two, 120)
    saveMyGroove('B', '12/8', [drumBar({ kick: 'x..x..x..x..' })], 120)
    saveMyGroove('A', '4/4', [two[1]], 120)
    expect(myGroovesState.grooves.map((groove) => groove.name)).toEqual(['A', 'B'])
    expect(new Set(myGroovesState.grooves.map((groove) => groove.id)).size).toBe(2)
    const restore = removeMyGroove(myGroovesState.grooves[1].id)
    expect(again().map((groove) => groove.name)).toEqual(['A'])
    restore()
    expect(again().map((groove) => groove.name)).toEqual(['A', 'B'])
  })

  it('knows triplets', () => {
    expect(saveMyGroove('S', '4/4', [drumBar({ ride: 'x.xx.xx.xx.x' })], 120)?.feel).toBe('shuffle')
    expect(saveMyGroove('W', '3/4', [drumBar({ ride: 'x.x.x.x.x.x.' })], 120)?.feel).toBe('straight')
  })

  it('leaves out what is broken or not ours', () => {
    const good = {
      id: 'mine-1',
      name: 'Good',
      tempo: 100,
      patterns: { '4/4': { phrase: [{ kick: 'x...x...' }] } },
    }
    const broken = (phrase: unknown, meter = '4/4') => ({ ...good, patterns: { [meter]: { phrase } } })
    const data = [
      good,
      null,
      7,
      { id: 1 },
      broken([]),
      broken('x...'),
      broken([{ kick: 'x?..' }]),
      broken([{ kick: 'x......' }]),
      broken([{ spoon: 'x...x...' }]),
      broken([null]),
      broken([{ kick: 7 }]),
      broken([{ kick: 'x...' }], 'four'),
      broken(Array(40).fill({ kick: 'x...x...' })),
    ]
    expect(readGrooves(data).map((groove) => groove.name)).toEqual(['Good'])
    expect(readGrooves({})).toEqual([])
    localStorage.setItem('guitartab:myGrooves', '{oops')
    expect(again()).toEqual([])
  })

  it('says so when the browser stores nothing', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => null,
      setItem: () => {
        throw new Error('QuotaExceeded')
      },
    })
    expect(saveMyGroove('A', '4/4', two, 120)).toBeNull()
    expect(myGroovesState.grooves).toEqual([])
    vi.unstubAllGlobals()
  })
})
