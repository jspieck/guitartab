// @vitest-environment happy-dom
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Beat, Note } from '../src/stores/song'
import { chordSpread, lateness, metricWeight, strumWeight, vary } from '../src/services/playback/humanFeel'
import { soundingFret } from '../src/utils/harmonics'
import { velocityOf } from '../src/utils/noteVelocity'

/**
 * How `notePlayback` performs a beat: techniques that depend on the notes around it (legato,
 * let ring, tremolo picking, grace notes) and a player's small unevenness.
 */

vi.mock('../src/services/audio/audioGraph', () => ({ audioGraph: { getCurrentTime: () => 0 } }))
vi.mock('../src/services/audio/samplePlayer', () => ({ samplePlayer: {} }))

interface Played {
  string: number
  fret: number
  volume: number
  start: number
  duration: number
  slideTo: number | null
  legato?: boolean
  ring?: number
}

let Song: (typeof import('../src/stores/song'))['default']
let Settings: (typeof import('../src/stores/settingsState'))['default']
let playback: (typeof import('../src/services/playback/notePlayback'))['notePlayback']
const played: Played[] = []
const player = {
  beatStart: null,
  playFret: (...a: unknown[]) => {
    const [, , string, fret, volume, start, duration, , , , slideTo, , how] = a as never[]
    const { legato, ring } = (how ?? {}) as { legato?: boolean; ring?: number }
    played.push({ string, fret, volume, start, duration, slideTo, legato, ring })
    return null
  },
} as never

beforeAll(async () => {
  Song = (await import('../src/stores/song')).default
  Settings = (await import('../src/stores/settingsState')).default
  playback = (await import('../src/services/playback/notePlayback')).notePlayback
})

const note = (fret: number, extra: Partial<Note> = {}): Note => ({ ...Song.defaultNote(), fret, ...extra })

function beat(duration: string, notes: Record<number, Note>, extra: Partial<Beat> = {}): Beat {
  const made = {
    ...Song.defaultMeasure(),
    duration: duration as never,
    notes: [] as (Note | null)[],
    ...extra,
  }
  for (const [string, one] of Object.entries(notes)) made.notes[Number(string)] = one
  return made
}

/** Plays beat `beatId` of a one-bar song at 1 s; a whole note lasts 2 s. */
function play(beats: Beat[], beatId: number, duration = 0.5): Played[] {
  Song.initEmptySong()
  Song.measures = [[[beats, []]]]
  Song.playBackInstrument[0] = { ...Song.playBackInstrument[0], volume: 100, mute: false, solo: false }
  played.length = 0
  const target = { player, secondsPerWhole: 2 }
  playback.playBeat(0, 0, 0, beatId, duration, 1, beats[beatId], undefined, target)
  return [...played]
}

beforeEach(() => {
  Settings.humanFeel = false
})

describe('techniques across notes', () => {
  it('hammers on, pulls off and slides into a note without a pick', () => {
    const into = (first: Partial<Note>, second = 7) =>
      play([beat('q', { 2: note(5, first) }), beat('q', { 2: note(second) })], 1)[0].legato
    expect(into({ pullDown: true })).toBe(true)
    expect(into({ slide: true })).toBe(true)
    expect(into({})).toBe(false)
    // the same fret again can only be picked
    expect(into({ pullDown: true }, 5)).toBe(false)
  })

  it('lets a note ring until its string is played again, at most to the bar end', () => {
    const ring = { letRing: true }
    const arpeggio = [
      beat('q', { 0: note(3, ring) }),
      beat('q', { 1: note(2, ring) }),
      beat('q', { 0: note(1, ring) }),
      beat('q', { 2: note(0, ring) }),
    ]
    expect(play(arpeggio, 0)[0]).toMatchObject({ duration: 0.5, ring: 1 })
    expect(play(arpeggio, 1)[0]).toMatchObject({ duration: 0.5, ring: 1.5 })
    expect(play(arpeggio, 3)[0]).toMatchObject({ duration: 0.5, ring: 0.5 })
  })

  it('picks a tremolo note again and again, upstrokes lighter', () => {
    const notes = play([beat('q', { 2: note(5, { tremoloPicking: true, tremoloPickingLength: 's' }) })], 0)
    expect(notes.map(({ start }) => start)).toEqual([1, 1.125, 1.25, 1.375])
    expect(notes.every(({ duration }) => duration === 0.125)).toBe(true)
    expect(notes[1].volume).toBeLessThan(notes[0].volume)
  })

  it('slides a grace note into its note', () => {
    const graceObj = { fret: 4, duration: 's', transition: 'slide' } as Note['graceObj']
    const [grace, main] = play([beat('h', { 4: note(6, { graceObj }) })], 0, 1)
    expect(grace).toMatchObject({ fret: 4, slideTo: 6, start: 1 })
    expect(main).toMatchObject({ fret: 6, legato: true, start: 1.125 })
  })

  it('makes accents louder and gives them a higher velocity', () => {
    const volume = (extra: Partial<Note>) => play([beat('q', { 0: note(3, extra) })], 0)[0].volume
    expect(volume({ accentuated: true })).toBeGreaterThan(volume({}))
    expect(volume({ heavyAccentuated: true })).toBeGreaterThan(volume({ accentuated: true }))
    expect(velocityOf({ dynamic: 'mf' }, note(1, { accentuated: true }))).toBe(94)
    expect(velocityOf({ dynamic: 'fff' }, note(1, { heavyAccentuated: true }))).toBe(127)
  })

  it('sounds harmonics at their pitch', () => {
    expect(soundingFret({ fret: 7, artificialStyle: 'N.H.' })).toBe(19)
    expect(soundingFret({ fret: 12, artificialStyle: 'N.H.' })).toBe(12)
    expect(soundingFret({ fret: 5, artificialStyle: 'A.H.' })).toBe(17)
    expect(soundingFret({ fret: 5 })).toBe(5)
  })
})

describe('human feel', () => {
  it('plays exactly as written when switched off', () => {
    const chord = { 0: note(3), 1: note(2), 2: note(0) }
    expect(play([beat('q', chord)], 0).map(({ start, volume }) => [start, volume])).toEqual([
      [1, 1],
      [1, 1],
      [1, 1],
    ])
  })

  it('crosses the strings of a chord one after the other, within a few milliseconds', () => {
    Settings.humanFeel = true
    const starts = play([beat('q', { 0: note(3), 1: note(2), 2: note(0) })], 0).map(({ start }) => start)
    expect(starts[0]).toBeGreaterThanOrEqual(1)
    expect(starts[1]).toBeGreaterThan(starts[0])
    expect(starts[2]).toBeGreaterThan(starts[1])
    expect(starts[2]).toBeLessThan(1.02)
  })

  it('varies evenly between 0 and 1 and repeats for the same place', () => {
    const values = Array.from({ length: 2000 }, (_, i) => vary(1, i, 3))
    expect(Math.min(...values)).toBeGreaterThanOrEqual(0)
    expect(Math.max(...values)).toBeLessThan(1)
    expect(values.reduce((sum, value) => sum + value, 0) / values.length).toBeCloseTo(0.5, 1)
    expect(new Set(values).size).toBeGreaterThan(1990)
    expect(vary(1, 7, 3)).toBe(values[7])
  })

  it('stays below what is heard as a mistake', () => {
    for (let i = 0; i < 200; i += 1) {
      expect(lateness(false, i)).toBeLessThan(0.01)
      expect(lateness(true, i)).toBeLessThan(0.005)
      expect(chordSpread(5, 6, true, i)).toBeLessThan(0.02)
    }
    expect(chordSpread(0, 1, true, 1)).toBe(0)
  })

  it('leans on the beats: hi-hat eighths and sixteenths get lighter, dotted beats in 6/8', () => {
    const bar = [0, 4, 8, 16].map((ticks) => metricWeight(ticks, 4, 4, true))
    expect(bar).toEqual([1.05, 0.72, 0.84, 1])
    expect(metricWeight(24, 6, 8, true)).toBe(1)
    expect(metricWeight(8, 6, 8, true)).toBe(0.84)
    // triplet eighths in 4/4 add up to fractions of ticks
    expect(metricWeight(16 / 3 + 16 / 3 + 16 / 3, 4, 4, true)).toBe(1)
  })

  it('strums hardest on the strings it meets first, up lighter than down', () => {
    expect(strumWeight(0, 6, false)).toBeGreaterThan(strumWeight(5, 6, false))
    expect(strumWeight(0, 6, true)).toBeLessThan(strumWeight(0, 6, false))
  })
})
