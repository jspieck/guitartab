import { describe, expect, it } from 'vitest'
import { simplifyBar, splitTicks, type SourceEvent } from '../src/utils/easyVersion'

const EIGHTHS = { grid: 8, keep: 'bass-and-top' } as const
let source = 0
const event = (start: number, length: number, ...pitches: number[]): SourceEvent => ({
  start,
  length,
  pitches,
  source: source++,
})
const ticks = (beats: { ticks: number; dotted: boolean }[]) =>
  beats.reduce((sum, beat) => sum + beat.ticks * (beat.dotted ? 1.5 : 1), 0)

describe('splitTicks', () => {
  it('says a length with plain and dotted note values', () => {
    expect(splitTicks(64)).toEqual([{ base: 64, dotted: false }])
    expect(splitTicks(24)).toEqual([{ base: 16, dotted: true }])
    expect(splitTicks(40)).toEqual([
      { base: 32, dotted: false },
      { base: 8, dotted: false },
    ])
    expect(splitTicks(28)).toEqual([
      { base: 16, dotted: true },
      { base: 4, dotted: false },
    ])
  })
})

describe('simplifyBar', () => {
  it('thins a sixteenth run to eighths, keeping the notes on the grid', () => {
    const run = Array.from({ length: 16 }, (_, i) => event(i * 4, 4, 60 + i))
    const easy = simplifyBar(run, 64, EIGHTHS)
    expect(easy.map((beat) => beat.pitches)).toEqual([[60], [62], [64], [66], [68], [70], [72], [74]])
    expect(easy.every((beat) => beat.ticks === 8 && !beat.dotted)).toBe(true)
  })

  it('keeps the lowest and the top note of a chord, or the top note only', () => {
    const chord = [event(0, 64, 40, 47, 52, 56, 59, 64)]
    expect(simplifyBar(chord, 64, EIGHTHS)).toEqual([
      { ticks: 64, dotted: false, pitches: [40, 64], sources: [chord[0].source] },
    ])
    expect(simplifyBar(chord, 64, { grid: 8, keep: 'top' })[0].pitches).toEqual([64])
  })

  it('moves a triplet and a syncopation to the nearest eighth and fills rests', () => {
    // Quarter-note triplet at 0, 10.67, 21.33; then a note at 36 (a sixteenth after beat 3).
    const bar = [event(0, 32 / 3, 60), event(32 / 3, 32 / 3, 62), event(64 / 3, 32 / 3, 64), event(36, 4, 65)]
    const easy = simplifyBar(bar, 64, EIGHTHS)
    expect(ticks(easy)).toBe(64)
    expect(easy.filter((beat) => beat.pitches.length > 0).map((beat) => beat.pitches[0])).toEqual([
      60, 62, 64, 65,
    ])
  })

  it('strikes a tied note again on the downbeat only', () => {
    const bar = [
      { ...event(0, 32, 50), tied: true },
      { ...event(32, 32, 52), tied: true },
    ]
    const easy = simplifyBar(bar, 64, EIGHTHS)
    expect(easy[0].pitches).toEqual([50])
    expect(easy.slice(1).every((beat) => beat.pitches.length === 0)).toBe(true)
  })

  it('fills every meter exactly, on eighths or quarters', () => {
    for (const barTicks of [64, 48, 40, 56, 28, 24, 72]) {
      for (const grid of [8, 16]) {
        const bar = Array.from({ length: Math.floor(barTicks / 4) }, (_, i) => event(i * 4, 4, 50 + (i % 7)))
        const easy = simplifyBar(bar, barTicks, { grid, keep: 'top' })
        expect(ticks(easy), `${barTicks} on ${grid}`).toBe(barTicks)
        expect(easy.every((beat) => beat.pitches.length <= 1)).toBe(true)
      }
    }
    expect(simplifyBar([], 64, EIGHTHS)).toEqual([{ ticks: 64, dotted: false, pitches: [], sources: [] }])
  })
})
