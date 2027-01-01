import { describe, expect, it } from 'vitest'
import type { Beat, MeasureMetaInfo, Note, Track } from '../src/types/song'
import { darkOn, pitchRange, previewNotes } from '../src/components/arranger/notePreview'

const beat = (duration: string, frets: Record<number, number> = {}): Beat => {
  const notes: (Note | null)[] = []
  for (const [string, fret] of Object.entries(frets)) notes[Number(string)] = { fret } as Note
  return { duration, notes, effects: {} } as unknown as Beat
}
const meta = { numerator: 3, denominator: 4 } as MeasureMetaInfo

describe('note previews', () => {
  it('place notes by time in the bar and by pitch in the track', () => {
    const song = {
      measures: [[[[beat('q', { 0: 0 }), beat('qr'), beat('q', { 1: 12, 0: 0 })], [beat('h')]]]],
      measureMeta: [meta],
      tracks: [{ strings: [40, 45], mutedBars: [0] } as unknown as Track],
    }
    const range = pitchRange(song, 0)
    expect(range).toEqual([40, 57])
    const notes = previewNotes(song, 0, 0, range)
    expect(notes.map(({ start, length, height }) => [start, length, height])).toEqual([
      [0, 1 / 3, 0],
      [2 / 3, 1 / 3, 0],
      [2 / 3, 1 / 3, 1],
    ])
    expect(notes.every(({ muted }) => muted)).toBe(true)
  })

  it('give a narrow or an empty track some height', () => {
    const tracks = [{ strings: [40] } as unknown as Track]
    const song = { measures: [[[[beat('q', { 0: 5 })]]]], measureMeta: [meta], tracks }
    expect(pitchRange(song, 0)).toEqual([39, 51])
    expect(pitchRange({ ...song, measures: [[[[beat('qr')]]]] }, 0)).toEqual([0, 1])
  })

  it('draw dark on light rows, light on dark ones', () => {
    expect(darkOn('#F8B195')).toBe(true)
    expect(darkOn('#2A363B')).toBe(false)
    expect(darkOn('rgb(10, 20, 30)')).toBe(false)
  })
})
