import { describe, expect, it } from 'vitest'
import { decompressGtBytes, GT_MAX_TEXT_LENGTH, inspectGtBytes, inspectGtText } from '../src/utils/gtDocument'
import { compressGtContent } from '../src/utils/gtSerialization'

/** The check every library upload passes (server and app): only a whole .gt document gets through. */

const part = {
  description: { title: '  Song  ', artist: 'Band' } as unknown,
  measures: [[[], []]] as unknown,
  meta: [{}, {}] as unknown,
  tracks: [{}] as unknown,
  mixer: [{}] as unknown,
  drums: [] as unknown,
}
const text = (changes: Partial<typeof part> = {}, extra: string[] = []) =>
  [...Object.values({ ...part, ...changes }).map((value) => JSON.stringify(value)), ...extra].join('%%%')
const replacePart = (index: number, json: string) =>
  text()
    .split('%%%')
    .map((value, i) => (i === index ? json : value))
    .join('%%%')

describe('inspectGtText', () => {
  it('reads title, artist and track count, with or without the practice part', () => {
    const summary = { title: 'Song', artist: 'Band', trackCount: 1, textLength: text().length }
    expect(inspectGtText(text())).toEqual(summary)
    expect(inspectGtText(text({}, ['{}']))).toMatchObject({ trackCount: 1 })
  })

  it('takes the author for a missing artist, and cuts long or wrong titles', () => {
    const description = { title: 'x'.repeat(300), artist: ' ', author: 'Writer' }
    expect(inspectGtText(text({ description }))).toMatchObject({ title: 'x'.repeat(200), artist: 'Writer' })
    expect(inspectGtText(text({ description: { title: 5 } }))).toMatchObject({ title: '', artist: '' })
  })

  it.each([
    ['too few parts', text().split('%%%').slice(0, 5).join('%%%')],
    ['too many parts', text({}, ['{}', '{}'])],
    ['no description', text({ description: null })],
    ['a description that is a list', text({ description: [] })],
    ['a description that is text', text({ description: 'Song' })],
    ['bars that are no list', text({ measures: {} })],
    ['bar metadata that is no list', text({ meta: {} })],
    ['tracks that are no list', text({ tracks: {} })],
    ['no tracks', text({ measures: [], tracks: [] })],
    [
      'fewer tracks than bar lists',
      text({
        measures: [
          [[], []],
          [[], []],
        ],
      }),
    ],
    ['a track with a missing bar', text({ measures: [[[], []], [[]]], tracks: [{}, {}] })],
    ['a track without bars', text({ measures: [[[], []], null], tracks: [{}, {}] })],
    ['a damaged mixer part', replacePart(4, '[{')],
    ['a damaged drum part', replacePart(5, '')],
    ['more text than a song can have', `${text()}${' '.repeat(GT_MAX_TEXT_LENGTH)}`],
  ])('refuses %s', (_name, damaged) => {
    expect(inspectGtText(damaged)).toBeNull()
  })
})

describe('inspectGtBytes', () => {
  it('reads a compressed document and refuses anything else', () => {
    const bytes = compressGtContent(text())
    expect(inspectGtBytes(bytes)).toMatchObject({ title: 'Song', trackCount: 1 })
    expect(decompressGtBytes(bytes)).toBe(text())
    for (const wrong of [new Uint8Array(), bytes.slice(0, -1), new Uint8Array([1, 2, 3, 4])])
      expect(inspectGtBytes(wrong)).toBeNull()
  })
})
