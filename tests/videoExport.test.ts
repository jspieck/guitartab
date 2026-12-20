import { describe, expect, it } from 'vitest'
import { aacAudioSpecificConfig, buildMp4, listBoxes } from '../src/services/videoExport/mp4Writer'
import { buildWebm, listElements, vint } from '../src/services/videoExport/webmWriter'
import {
  beatIndexAt,
  buildBeatTimeline,
  cameraTarget,
  playheadAt,
  rowChanges,
  scrollAt,
  type TimelineBeat,
} from '../src/services/videoExport/videoTimeline'
import { dockFretCount, frameLayout, fretPositions } from '../src/services/videoExport/frameLayout'
import type { MediaSample } from '../src/services/videoExport/webCodecs'
import type { RenderPlan } from '../src/services/audioExport/renderPlan'

function samples(
  count: number,
  stepUs: number,
  size: (index: number) => number,
  keyEvery = 0,
): MediaSample[] {
  return Array.from({ length: count }, (_, index) => ({
    data: new Uint8Array(size(index)).fill(index & 0xff),
    timestamp: index * stepUs,
    duration: stepUs,
    key: keyEvery > 0 ? index % keyEvery === 0 : true,
  }))
}

function u32(bytes: Uint8Array, at: number): number {
  return new DataView(bytes.buffer, bytes.byteOffset).getUint32(at)
}

/** The first box of `type` inside the box at `start` (searching nested containers). */
function findBox(
  bytes: Uint8Array,
  path: string[],
  start = 0,
  end = bytes.length,
): { start: number; size: number } | null {
  const [type, ...rest] = path
  for (const found of listBoxes(bytes, start, end)) {
    if (found.type !== type) continue
    if (rest.length === 0) return found
    // stsd and the sample entries have fields before their child boxes
    const skip = ({ stsd: 16, mp4a: 36, avc1: 86 } as Record<string, number>)[type] ?? 8
    const inner = findBox(bytes, rest, found.start + skip, found.start + found.size)
    if (inner != null) return inner
  }
  return null
}

describe('MP4 writer', () => {
  const video = {
    width: 1280,
    height: 720,
    avcC: Uint8Array.of(1, 0x64, 0, 0x1f, 0xff, 0xe0, 0),
    samples: samples(90, 1_000_000 / 30, (index) => (index % 30 === 0 ? 500 : 50 + index), 30),
  }
  const audio = {
    codec: 'aac' as const,
    sampleRate: 48000,
    channels: 2,
    description: aacAudioSpecificConfig(48000, 2),
    samples: samples(141, (1024 / 48000) * 1e6, () => 30),
  }
  const file = buildMp4(video, audio)

  it('writes ftyp, moov before mdat, and mdat holds every sample', () => {
    const top = listBoxes(file)
    expect(top.map((b) => b.type)).toEqual(['ftyp', 'moov', 'mdat'])
    expect(top[2].start + top[2].size).toBe(file.length)
    const total = [...video.samples, ...audio.samples].reduce((sum, s) => sum + s.data.length, 0)
    expect(top[2].size).toBe(total + 8)
  })

  it('has a video and an audio track with their sample tables', () => {
    const traks = listBoxes(file, findBox(file, ['moov'])!.start + 8).filter((b) => b.type === 'trak')
    expect(traks).toHaveLength(2)
    const avc1 = findBox(file, ['moov', 'trak', 'mdia', 'minf', 'stbl', 'stsd', 'avc1'])
    expect(avc1).not.toBeNull()
    const stsz = findBox(file, ['moov', 'trak', 'mdia', 'minf', 'stbl', 'stsz'])!
    expect(u32(file, stsz.start + 16)).toBe(90)
    const stss = findBox(file, ['moov', 'trak', 'mdia', 'minf', 'stbl', 'stss'])!
    expect(u32(file, stss.start + 12)).toBe(3) // key frames 1, 31, 61
    expect(findBox(file, ['moov', 'trak', 'mdia', 'minf', 'stbl', 'stsd', 'mp4a', 'esds'])).not.toBeNull()
  })

  it('points the chunk offsets at the samples', () => {
    const stco = findBox(file, ['moov', 'trak', 'mdia', 'minf', 'stbl', 'stco'])!
    const first = u32(file, stco.start + 16)
    // the first video sample (500 bytes of 0x00) starts there
    expect(file[first]).toBe(0)
    expect(first).toBe(listBoxes(file)[2].start + 8)
    const count = u32(file, stco.start + 12)
    expect(count).toBe(3) // 90 frames at 30 fps in one-second chunks
    const second = u32(file, stco.start + 20)
    expect(file[second]).toBe(30) // the second chunk starts with frame 30
  })

  it('gives the movie the length of the longest track', () => {
    const mvhd = findBox(file, ['moov', 'mvhd'])!
    expect(u32(file, mvhd.start + 12 + 8)).toBe(1000)
    // audio: 141 × 1024 samples at 48 kHz ≈ 3008 ms
    expect(u32(file, mvhd.start + 12 + 12)).toBe(3008)
  })

  it('writes Opus as an Opus sample entry with dOps', () => {
    const opus = buildMp4(video, { ...audio, codec: 'opus', description: null, preSkip: 312 })
    expect(findBox(opus, ['moov', 'trak', 'mdia', 'minf', 'stbl', 'stsd', 'avc1'])).not.toBeNull()
    const text = new TextDecoder('latin1').decode(opus.subarray(0, 4000))
    expect(text).toContain('Opus')
    expect(text).toContain('dOps')
  })

  it('makes the AAC-LC config for 48 kHz stereo', () => {
    expect(Array.from(aacAudioSpecificConfig(48000, 2))).toEqual([0x11, 0x90])
  })
})

describe('WebM writer', () => {
  it('encodes EBML sizes', () => {
    expect(Array.from(vint(5))).toEqual([0x85])
    expect(Array.from(vint(200))).toEqual([0x40, 200])
    expect(Array.from(vint(1, 8))).toEqual([1, 0, 0, 0, 0, 0, 0, 1])
  })

  const video = {
    codec: 'vp9' as const,
    width: 1920,
    height: 1080,
    samples: samples(120, 1e6 / 30, () => 40, 60),
  }
  const audio = {
    sampleRate: 48000,
    channels: 2,
    opusHead: new Uint8Array(19),
    codecDelay: 6_500_000,
    samples: samples(200, 20_000, () => 10),
  }
  const file = buildWebm(video, audio)

  it('writes the EBML header and one segment to the end of the file', () => {
    const top = listElements(file)
    expect(top.map((e) => e.id)).toEqual([0x1a45dfa3, 0x18538067])
    expect(top[1].body + top[1].size).toBe(file.length)
  })

  it('starts a cluster at each video key frame and indexes them in the cues', () => {
    const segment = listElements(file)[1]
    const children = listElements(file, segment.body, segment.body + segment.size)
    const ids = children.map((e) => e.id)
    expect(ids.slice(0, 3)).toEqual([0x114d9b74, 0x1549a966, 0x1654ae6b])
    const clusters = children.filter((e) => e.id === 0x1f43b675)
    expect(clusters).toHaveLength(2) // key frames at 0 s and 2 s
    expect(ids[ids.length - 1]).toBe(0x1c53bb6b)
    // a cue's cluster position is relative to the segment's body
    const cues = children[children.length - 1]
    const cuePoints = listElements(file, cues.body, cues.body + cues.size)
    expect(cuePoints).toHaveLength(2)
    const positions = listElements(file, cuePoints[1].body, cuePoints[1].body + cuePoints[1].size)
    const track = positions.find((e) => e.id === 0xb7)!
    const position = listElements(file, track.body, track.body + track.size).find((e) => e.id === 0xf1)!
    let value = 0
    for (let i = 0; i < position.size; i += 1) value = value * 256 + file[position.body + i]
    // …and lands on the second cluster's id
    expect(Array.from(file.subarray(segment.body + value, segment.body + value + 4))).toEqual([
      0x1f, 0x43, 0xb6, 0x75,
    ])
    expect(segment.body + value).toBeLessThan(clusters[1].body)
    expect(segment.body + value).toBeGreaterThan(clusters[0].body)
  })

  it('puts every sample into a block', () => {
    const segment = listElements(file)[1]
    const clusters = listElements(file, segment.body, segment.body + segment.size).filter(
      (e) => e.id === 0x1f43b675,
    )
    const blocks = clusters.flatMap((cluster) =>
      listElements(file, cluster.body, cluster.body + cluster.size).filter((e) => e.id === 0xa3),
    )
    expect(blocks).toHaveLength(320)
    // block header: track number, int16 timecode, flags; the first block is the key frame
    expect(file[blocks[0].body]).toBe(0x81)
    expect(file[blocks[0].body + 3] & 0x80).toBe(0x80)
  })
})

describe('video timeline', () => {
  const plan: RenderPlan = {
    countInClicks: [],
    duration: 6,
    bars: [
      { blockId: 0, from: 0, to: 1, start: 0, bpm: 120, secondsPerWhole: 2 },
      { blockId: 1, from: 0, to: 1, start: 2, bpm: 120, secondsPerWhole: 2 },
      // a repeat: bar 0 again
      { blockId: 0, from: 0, to: 1, start: 4, bpm: 120, secondsPerWhole: 2 },
    ],
  }
  const quarters = () => [0.25, 0.25, 0.25, 0.25]
  const beats = buildBeatTimeline(plan, quarters, 3)

  it('times every beat of the played bars, shifted by the title card', () => {
    expect(beats).toHaveLength(12)
    expect(beats[0]).toEqual({ time: 3, end: 3.5, blockId: 0, beatId: 0 })
    expect(beats[4]).toMatchObject({ time: 5, blockId: 1, beatId: 0 })
    expect(beats[8]).toMatchObject({ time: 7, blockId: 0, beatId: 0 })
  })

  it('cuts a loop to its part of the bar', () => {
    const loop: RenderPlan = {
      countInClicks: [],
      duration: 1,
      bars: [{ blockId: 2, from: 0.5, to: 1, start: 0, bpm: 120, secondsPerWhole: 2 }],
    }
    const cut = buildBeatTimeline(loop, quarters)
    expect(cut.map((b) => [b.beatId, b.time])).toEqual([
      [2, 0],
      [3, 0.5],
    ])
  })

  it('finds the sounding beat', () => {
    expect(beatIndexAt(beats, 0)).toBe(-1)
    expect(beatIndexAt(beats, 3)).toBe(0)
    expect(beatIndexAt(beats, 3.6)).toBe(1)
    expect(beatIndexAt(beats, 100)).toBe(11)
  })

  // bar 0 in row 0, bar 1 in row 1; beats 100 units apart
  const geometry = (beat: Pick<TimelineBeat, 'blockId' | 'beatId'>) => ({
    x: 100 + beat.beatId * 100,
    row: beat.blockId,
  })
  const barEnd = () => 500

  it('glides the playhead to the next beat and to the bar end before a new row', () => {
    expect(playheadAt(beats, 1, geometry, barEnd)).toEqual({ x: 100, row: 0, index: -1 })
    expect(playheadAt(beats, 3.25, geometry, barEnd)!.x).toBeCloseTo(150)
    // the last beat of bar 0 glides to its end, not back to bar 1's first beat
    expect(playheadAt(beats, 4.75, geometry, barEnd)!.x).toBeCloseTo(450)
    expect(playheadAt(beats, 5, geometry, barEnd)).toEqual({ x: 100, row: 1, index: 4 })
  })

  it('scrolls to the playing row with an eased move, starting a little early', () => {
    const changes = rowChanges(beats, geometry)
    expect(changes).toEqual([
      { time: 0, row: 0 },
      { time: 5, row: 1 },
      { time: 7, row: 0 },
    ])
    const topOf = (row: number) => row * 200
    expect(scrollAt(changes, 4, topOf)).toBe(0)
    // the scroll starts 0.3 s before the row's first beat and ends just after it
    expect(scrollAt(changes, 4.6, topOf)).toBe(0)
    const middle = scrollAt(changes, 4.9, topOf)
    expect(middle).toBeGreaterThan(0)
    expect(middle).toBeLessThan(200)
    expect(scrollAt(changes, 5.15, topOf)).toBe(200)
    expect(scrollAt(changes, 8, topOf)).toBe(0)
  })

  it('keeps the portrait camera inside the sheet', () => {
    expect(cameraTarget(50, 600, 0, 1100)).toBe(0)
    expect(cameraTarget(600, 600, 0, 1100)).toBeCloseTo(390)
    expect(cameraTarget(1090, 600, 0, 1100)).toBe(500)
  })
})

describe('frame layout', () => {
  it('sizes the frame for the aspect and quality', () => {
    const landscape = frameLayout('landscape', '1080p', true)
    expect([landscape.width, landscape.height]).toEqual([1920, 1080])
    expect(landscape.sheet.y + landscape.sheet.height).toBe(landscape.dock!.y)
    expect(landscape.sheetView).toBe(1)
    const portrait = frameLayout('portrait', '720p', false)
    expect([portrait.width, portrait.height]).toEqual([720, 1280])
    expect(portrait.dock).toBeNull()
    expect(portrait.sheet.y + portrait.sheet.height).toBe(1280)
    expect(portrait.sheetView).toBeLessThan(1)
  })

  it('shows at least 12 frets and at most 24', () => {
    expect(dockFretCount(3)).toBe(12)
    expect(dockFretCount(14)).toBe(16)
    expect(dockFretCount(30)).toBe(24)
  })

  it('places frets narrowing towards the body', () => {
    const frets = fretPositions(0, 1000, 12)
    expect(frets[0]).toBe(0)
    expect(frets[12]).toBeCloseTo(1000)
    expect(frets[1] - frets[0]).toBeGreaterThan(frets[12] - frets[11])
  })
})
