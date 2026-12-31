import { describe, expect, it } from 'vitest'
import { dragEnd } from '../src/components/compact/sheetDrag'
import { barsPerFret, dragCapo, neckFrets, neckPosition, placeSectionLabels } from '../src/utils/songNeck'
import { stripChords, stripColumns, stripHeight } from '../src/utils/songChords'
import { layoutModeState, phoneMusic, setCompactEditing, setPhoneMode } from '../src/stores/layoutModeState'

const section = (text: string, startBlock: number, endBlock: number) =>
  ({ text, startBlock, endBlock }) as Parameters<typeof placeSectionLabels>[0][number]

describe('the song neck', () => {
  it('has a fret per bar, fewer in long songs', () => {
    expect([14, 24, 25, 40, 41, 80, 81, 160, 161].map(barsPerFret)).toEqual([1, 1, 2, 2, 4, 4, 8, 8, 16])
    expect(neckFrets(14).map((fret) => fret.inlays)).toEqual([0, 0, 1, 0, 1, 0, 1, 0, 1, 0, 0, 2, 0, 0])
  })

  it('ends at the last bar, without a dot past it', () => {
    const frets = neckFrets(41)
    expect(frets).toHaveLength(11)
    expect(frets.at(-1)).toMatchObject({ at: 41, inlays: 0 })
  })

  it('leaves out names that would touch, the looped one first', () => {
    const sections = [section('Intro', 0, 2), section('Verse', 2, 3), section('Outro', 13, 14)]
    const names = (first: number[] = []) =>
      placeSectionLabels(sections, 14, 280, first).map((label) => label.text)
    expect(names()).toEqual(['Intro', 'Outro'])
    expect(names([2])).toEqual(['Verse', 'Outro'])
    const last = placeSectionLabels(sections, 14, 280).at(-1)!
    expect(last.left + last.width).toBeLessThanOrEqual(280)
  })

  it('turns a finger into a position within the song', () => {
    expect(neckPosition(70, 280, 14)).toBe(3.5)
    expect(neckPosition(-5, 280, 14)).toBe(0)
    expect(neckPosition(999, 280, 14)).toBe(14)
    expect(neckPosition(10, 0, 14)).toBe(0)
  })

  it('keeps a bar between the capos', () => {
    expect(dragCapo([4, 8], 'end', 9.6, 14)).toEqual([4, 10])
    expect(dragCapo([4, 8], 'end', 1, 14)).toEqual([4, 5])
    expect(dragCapo([4, 8], 'end', 20, 14)).toEqual([4, 14])
    expect(dragCapo([4, 8], 'start', 12, 14)).toEqual([7, 8])
    expect(dragCapo([4.5, 7.5], 'start', 1.2, 14)).toEqual([1, 8])
  })
})

describe('letting go of a sheet', () => {
  const half = { half: 300, size: 700, speed: 0 }

  it('rests at the nearer height, or closes', () => {
    expect(dragEnd({ ...half, travelled: -200, offset: 100 })).toBe('full')
    expect(dragEnd({ ...half, travelled: 40, offset: 340 })).toBe('half')
    expect(dragEnd({ ...half, travelled: 200, offset: 500 })).toBe('close')
  })

  it('follows a throw', () => {
    expect(dragEnd({ ...half, travelled: 60, offset: 360, speed: 1.5 })).toBe('close')
    expect(dragEnd({ ...half, travelled: -60, offset: 240, speed: -1 })).toBe('full')
  })

  it('a tap switches the height; a side panel only closes', () => {
    expect(dragEnd({ ...half, travelled: 2, offset: 300 })).toBe('full')
    expect(dragEnd({ ...half, travelled: 0, offset: 0 })).toBe('half')
    const side = { half: 0, size: 420, speed: 0 }
    expect(dragEnd({ ...side, travelled: 80, offset: 80 })).toBe('full')
    expect(dragEnd({ ...side, travelled: 150, offset: 150 })).toBe('close')
  })
})

describe('the chord strip', () => {
  const beat = (name: string, frets: number[]) => ({ chord: { name, frets, fingers: [] } })
  const bars = (...beats: unknown[]) => [[beats]] as unknown as Parameters<typeof stripChords>[0]

  it('shows every fingering once, in song order, and no bare names', () => {
    const song = bars(
      beat('Am', [0, 1, 2]),
      beat('C', [0, 1, 0]),
      {},
      beat('Am', [0, 1, 2]),
      beat('N.C.', [-1, -1]),
    )
    expect(stripChords(song, 350).map((chord) => chord.name)).toEqual(['Am', 'C'])
  })

  it('moves the chords together before it takes a second line, and stops after two', () => {
    expect(stripColumns(6, 350)).toEqual({ perLine: 6, chordWidth: 58 })
    expect(stripColumns(7, 350)).toEqual({ perLine: 7, chordWidth: 50 })
    expect(stripHeight(7, 350)).toBe(stripHeight(1, 350))
    expect(stripHeight(8, 350)).toBe(2 * stripHeight(1, 350))
    const many = bars(...Array.from({ length: 30 }, (_, index) => beat(`C${index}`, [index])))
    expect(stripChords(many, 350)).toHaveLength(14)
  })
})

describe('phone modes', () => {
  it('edits in one mode only, and paper looks like the desktop', () => {
    layoutModeState.compact = true
    setPhoneMode('practice')
    expect(layoutModeState.editing).toBe(false)
    setCompactEditing(true)
    expect([layoutModeState.mode, layoutModeState.editing]).toEqual(['edit', true])
    setCompactEditing(false)
    expect(layoutModeState.mode).toBe('play')
    expect(phoneMusic()).toBe(true)
    layoutModeState.paper = true
    expect(phoneMusic()).toBe(false)
    layoutModeState.paper = false
    layoutModeState.compact = false
    expect(phoneMusic()).toBe(false)
  })
})
