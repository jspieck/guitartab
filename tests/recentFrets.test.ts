import { describe, expect, it } from 'vitest'
import { RECENT_FRET_COUNT, withRecentFret } from '../src/utils/recentFrets'

describe('recent frets (touch pad)', () => {
  it('puts the newest first, each fret once', () => {
    let recent: number[] = []
    for (const fret of [5, 7, 5, 8, 0]) recent = withRecentFret(recent, fret)
    expect(recent).toEqual([0, 8, 5, 7])
  })

  it('keeps one row of frets', () => {
    let recent: number[] = []
    for (let fret = 0; fret < 12; fret += 1) recent = withRecentFret(recent, fret)
    expect(recent).toEqual([11, 10, 9, 8, 7, 6, 5])
    expect(recent).toHaveLength(RECENT_FRET_COUNT)
  })
})
