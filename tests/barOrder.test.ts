import { describe, expect, it } from 'vitest'
import type { Beat, MeasureMetaInfo } from '../src/types/song'
import {
  arrangeClefs,
  arrangeMetas,
  arrangeTrack,
  repeatGroups,
  type BarItem,
} from '../src/services/arranger/barOrder'
import { buildPlayOrder } from '../src/services/playback/playOrder'
import { beat, meta, note } from './helpers/songBuilders'

/** Bars in another order (Big win 53): what the bars say about their neighbours stays true. */

const range = (first: number, end: number, extra: object = {}): BarItem[] =>
  Array.from({ length: end - first }, (_, i) => ({ from: first + i, ...extra }))
const moved = (first: number, end: number) => range(first, end, { moved: true })
const copy = (first: number, end: number) => range(first, end, { copy: true })

/** '|:' opens a repeat, ':|' closes it, '[1' and '[2' are endings; one word per bar. */
function bars(text: string): MeasureMetaInfo[] {
  return text.split(' ').map((code, i) =>
    meta(4, 4, {
      ...(i === 0 ? { bpm: 100, timeMeterPresent: true } : {}),
      repeatOpen: code.includes('|:'),
      ...(code.includes(':|') ? { repeatClose: 1 } : {}),
      ...(/\[\d/.test(code) ? { repeatAlternative: 1 << (Number(/\[(\d)/.exec(code)![1]) - 1) } : {}),
    }),
  )
}
const signs = (metas: MeasureMetaInfo[]) =>
  metas
    .map(
      (m) =>
        `${m.repeatOpen ? '|:' : ''}${m.repeatAlternative ? `[${Math.log2(m.repeatAlternative) + 1}` : ''}.${m.repeatClose != null ? ':|' : ''}`,
    )
    .join(' ')
const played = (metas: MeasureMetaInfo[]) => buildPlayOrder(metas).map(({ blockId }) => blockId)

describe('repeats', () => {
  it('finds the bars of each repeat, its last ending included', () => {
    expect(repeatGroups(bars('. :| |:. . [1:| [2 .'))).toEqual([
      { start: 0, end: 1, voltas: false },
      { start: 2, end: 5, voltas: true },
    ])
  })

  it('moves with all its bars, and gets an opening sign when it relied on the song start', () => {
    const { metas, tornRepeats } = arrangeMetas(bars('. :| . .'), [...range(2, 4), ...moved(0, 2)])
    expect(signs(metas)).toBe('. . |:. .:|')
    expect(tornRepeats).toBe(0)
    expect(played(metas)).toEqual([0, 1, 2, 3, 2, 3])
  })

  it('stays around its bars when they change places', () => {
    const { metas } = arrangeMetas(bars('. |: . . :| .'), [
      { from: 0 },
      ...moved(3, 5),
      ...range(1, 3),
      { from: 5 },
    ])
    expect(signs(metas)).toBe('. |:. . . .:| .')
  })

  it('stays with the bars that stay when the others leave, and says so', () => {
    const { metas, tornRepeats } = arrangeMetas(bars('|: . . :| . .'), [
      ...range(0, 2),
      ...range(4, 6),
      ...moved(2, 4),
    ])
    expect(signs(metas)).toBe('|:. .:| . . . .')
    expect(tornRepeats).toBe(1)
  })

  it('shrinks when some of its bars are deleted', () => {
    expect(signs(arrangeMetas(bars('. |: . :| .'), [{ from: 0 }, ...range(2, 5)]).metas)).toBe('. |:. .:| .')
    expect(signs(arrangeMetas(bars('. |: . :| .'), [...range(0, 3), { from: 4 }]).metas)).toBe('. |:. .:| .')
  })

  it('with voltas: moves whole, and is plain once an ending is missing', () => {
    const song = bars('. |: [1:| [2 .')
    expect(signs(arrangeMetas(song, [{ from: 0 }, { from: 4 }, ...moved(1, 4)]).metas)).toBe(
      '. . |:. [1.:| [2.',
    )
    const torn = arrangeMetas(song, [...range(0, 3), { from: 4 }])
    expect(signs(torn.metas)).toBe('. . . .')
    expect(torn.tornRepeats).toBe(1)
  })

  it('a copy keeps a repeat it holds completely and drops parts of one', () => {
    const song = bars('|: :| |: . :| .')
    expect(signs(arrangeMetas(song, [...range(0, 2), ...copy(0, 2), ...range(2, 6)]).metas)).toBe(
      '|:. .:| |:. .:| |:. . .:| .',
    )
    // half of the second repeat, copied inside it: the repeat grows around the copy
    expect(signs(arrangeMetas(song, [...range(0, 3), ...copy(2, 3), ...range(3, 6)]).metas)).toBe(
      '|:. .:| |:. . . .:| .',
    )
  })

  it('a repeat that lands inside another one takes the outer signs off', () => {
    const { metas, tornRepeats } = arrangeMetas(bars('|: . :| |: :|'), [
      { from: 0 },
      ...moved(3, 5),
      ...range(1, 3),
    ])
    expect(signs(metas)).toBe('. |:. .:| . .')
    expect(tornRepeats).toBe(1)
  })
})

describe('tempo, time signature, chords and signs at the seams', () => {
  it('keeps every bar at its tempo', () => {
    const song = Array.from({ length: 6 }, (_, i) => meta(4, 4, i === 0 ? { bpm: 100 } : {}))
    song[2].bpm = 140
    song[4].bpm = 100
    const { metas } = arrangeMetas(song, [...moved(2, 4), ...range(0, 2), ...range(4, 6)])
    expect(metas.map((m) => m.bpm)).toEqual([140, undefined, 100, undefined, undefined, undefined])
  })

  it('shows the time signature where it changes', () => {
    const song = [
      meta(4, 4, { timeMeterPresent: true, bpm: 90 }),
      meta(3, 4, { timeMeterPresent: true }),
      meta(3, 4),
    ]
    const { metas } = arrangeMetas(song, [{ from: 2, moved: true }, { from: 0 }, { from: 1 }])
    expect(metas.map((m) => [m.numerator, m.timeMeterPresent])).toEqual([
      [3, true],
      [4, true],
      [3, true],
    ])
  })

  it('writes out the chord that was still going on, and silence as N.C.', () => {
    const song = [0, 1, 2, 3].map(() => meta(4, 4))
    song[1].chords = [{ tick: 0, name: 'Am' }]
    song[3].chords = [{ tick: 32, name: 'F' }]
    const { metas } = arrangeMetas(song, [{ from: 2, moved: true }, { from: 0 }, { from: 1 }, { from: 3 }])
    expect(metas.map((m) => m.chords?.map(({ tick, name }) => `${tick}${name}`).join(' '))).toEqual([
      '0Am',
      '0N.C.',
      '0Am',
      '32F',
    ])
    expect(song[2].chords).toBeUndefined()
  })

  it('moves D.S. and its targets with their bars and leaves them out of copies', () => {
    const song = [meta(4, 4, { directionTargets: ['Segno'] }), meta(4, 4, { directionJumps: ['DaSegno'] })]
    const { metas } = arrangeMetas(song, [...range(0, 2), ...copy(0, 2)])
    expect(metas.map((m) => m.directionTargets ?? m.directionJumps)).toEqual([
      ['Segno'],
      ['DaSegno'],
      undefined,
      undefined,
    ])
  })

  it('renumbers automations and keeps the clef of every bar', () => {
    const song = [meta(4, 4), meta(4, 4, { automations: [{ blockId: 1 } as never] }), meta(4, 4)]
    const items = [{ from: 1 }, { from: 2 }, { from: 0 }]
    expect(arrangeMetas(song, items).metas[0].automations[0].blockId).toBe(0)
    expect(arrangeClefs({ 1: 'bass' }, items, 'treble')).toEqual({ 0: 'bass', 2: 'treble' })
  })

  it('names the bars before the first marker once they stand elsewhere', () => {
    const song = [meta(4, 4), meta(4, 4, { marker: { text: 'Verse', color: { red: 0, green: 0, blue: 0 } } })]
    expect(
      arrangeMetas(song, [{ from: 1, moved: true }, { from: 0 }]).metas.map((m) => m.marker?.text),
    ).toEqual(['Verse', 'Intro'])
  })
})

describe('ties', () => {
  const tied = (fret: number, blockId: number, beatId: number) =>
    note(fret, { tied: true, tiedTo: { blockId, beatId } })
  const rests = () => [[beat('w')]]
  const ties = (track: Beat[][][]) =>
    track.map(([beats]) =>
      beats.map((b) => {
        const n = b.notes[0]
        return n == null ? '-' : n.tied ? `${n.fret}~${n.tiedTo.blockId}.${n.tiedTo.beatId}` : `${n.fret}`
      }),
    )
  // bar 1 rings on from bar 0 into bar 2
  const song: Beat[][][] = [
    [[beat('h', { 0: note(3) }), beat('h', { 0: note(5) })]],
    [[beat('w', { 0: tied(5, 0, 1) })]],
    [[beat('h', { 0: tied(5, 0, 1) }), beat('h', { 0: tied(5, 0, 1) })]],
    [[beat('w', { 0: note(7) })]],
  ]

  it('follow their note when both move', () => {
    const arranged = arrangeTrack(song, [{ from: 3 }, ...moved(0, 3)], 0, rests)
    expect(ties(arranged)).toEqual([['7'], ['3', '5'], ['5~1.1'], ['5~1.1', '5~1.1']])
    expect(arranged[0]).toBe(song[3])
  })

  it('torn by a move, the note sounds on its own and the rest holds on to it', () => {
    const arranged = arrangeTrack(song, [...range(0, 2), { from: 3 }, { from: 2, moved: true }], 0, rests)
    expect(ties(arranged)).toEqual([['3', '5'], ['5~0.1'], ['7'], ['5', '5~3.0']])
    expect(ties(song)[2]).toEqual(['5~0.1', '5~0.1'])
  })

  it('hold on to the same note of a copy in between', () => {
    const arranged = arrangeTrack(song, [...range(0, 2), ...copy(0, 2), ...range(2, 4)], 0, rests)
    expect(ties(arranged)).toEqual([['3', '5'], ['5~0.1'], ['3', '5'], ['5~2.1'], ['5~3.0', '5~4.0'], ['7']])
  })
})
