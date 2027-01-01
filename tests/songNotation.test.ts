import { describe, expect, it } from 'vitest'
import { GUITAR } from '../src/data/songBuilder'
import { drumBar, line } from '../src/data/songNotation'
import { riffBass, riffOn } from '../src/data/examples/heavy'

/** Each beat as duration, tuplet and `string/fret` (t = tied). */
const read = (beats: ReturnType<typeof line>[number]) =>
  beats.map((beat) => {
    const notes = Array.from(beat.notes).flatMap((note, string) =>
      note == null ? [] : [`${string}/${note.fret}${note.tied ? 't' : ''}`],
    )
    return [`${beat.duration}${beat.dotted ? '.' : ''}${beat.tuplet ?? ''}`, ...notes].join(' ')
  })

describe('song notation', () => {
  it('puts notes on the strings under the hand, or on the string that is named', () => {
    const [bar] = line(GUITAR, 'q:A4 q:C4 q:A4/2 q:-', { position: 5 })
    expect(read(bar)).toEqual(['q 5/5', 'q 3/5', 'q 4/10', 'qr'])
  })

  it('places chords one note per string and repeats flags on all of them', () => {
    const [bar] = line(GUITAR, 'h:A2+E3+A3p h:=', { position: 0 })
    expect(read(bar)).toEqual(['h 1/0 2/2 3/2', 'h 1/0t 2/2t 3/2t'])
    expect(bar[0].notes.filter(Boolean).every((note) => note!.palmMute)).toBe(true)
  })

  it('plays chord shapes and names the chord once', () => {
    const bars = line(GUITAR, '[Am] q:R q:D q:U q:1 | %', { shapes: { Am: 'x02210' } })
    expect(read(bars[0])).toEqual(['q 1/0', 'q 1/0 2/2 3/2 4/1 5/0', 'q 2/2 3/2 4/1 5/0', 'q 5/0'])
    expect(bars[0][0].chord?.frets).toEqual([0, 1, 2, 2, 0, -1])
    expect(bars[1][0].chord).toBeUndefined()
  })

  it('swings eighths into triplets and ties what crosses a beat', () => {
    const [bar] = line(GUITAR, 'e:E4 q:G4 e:E4 q.:A4 e:-', { swing: true, position: 5 })
    expect(read(bar)).toEqual(['q3 4/5', 'e3 4/8', 'q3 4/8t', 'e3 4/5', 'q 5/5', 'q3 5/5t', 'er3'])
  })

  it('refuses bars that are not full, unknown flags and notes out of reach', () => {
    expect(() => line(GUITAR, 'q:A4 q:A4')).toThrow('2 quarters')
    expect(() => line(GUITAR, 'w:A4?')).toThrow('Unknown flag')
    expect(() => line(GUITAR, 'w:E2', { position: 9 })).toThrow("Can't play")
  })

  it('writes drum grids with the length to the next hit', () => {
    expect(read(drumBar({ kick: 'x..x .... x.x. ....' }))).toEqual([
      'e. 0/36',
      's 0/36',
      'qr',
      'e 0/36',
      'e 0/36',
      'qr',
    ])
    expect(read(drumBar({ ride: 'x.. x.x' }, { steps: 3, quarters: 2 }))).toEqual([
      'q 4/51',
      'q3 4/51',
      'e3 4/51',
    ])
  })

  it('writes riffs by fret on a dropped low string; the bass plays the roots', () => {
    const text = 'e:M0! e:N3 q:P5~ h:-'
    const frets = (bars: ReturnType<typeof line>) =>
      bars[0].map(({ notes }) => Array.from(notes, (note) => note?.fret ?? null))
    const guitar = riffOn([36, 43, 48, 53, 57, 62])(text)
    expect(frets(guitar).slice(0, 3)).toEqual([
      [0, null, null, null, null, null],
      [3, null, null, null, null, null],
      [5, 5, 5, null, null, null],
    ])
    expect(guitar[0].slice(0, 2).map(({ notes }) => notes[0]?.palmMute)).toEqual([true, false])
    expect(
      frets(riffBass([24, 31, 36, 41])(text))
        .slice(0, 3)
        .map(([low]) => low),
    ).toEqual([0, 3, 5])
  })
})
