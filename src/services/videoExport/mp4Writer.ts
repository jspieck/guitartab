import type { MediaSample } from './webCodecs'

/**
 * A plain (not fragmented) MP4 file from encoded samples: `ftyp`, then `moov` with one video
 * track (H.264, `avc1` + the encoder's `avcC`) and one audio track (AAC `mp4a` + `esds`, or
 * Opus + `dOps`), then `mdat` with the samples interleaved in chunks of about a second.
 * `moov` comes first, so a player can start before the file is read to the end. Pure.
 *
 * Assumes what WebCodecs encoders give: samples in presentation order with no B-frames
 * (no `ctts`), one sample description per track.
 */

export interface Mp4VideoTrack {
  width: number
  height: number
  /** the `avcC` record (the encoder's decoder description) */
  avcC: Uint8Array
  samples: MediaSample[]
}

export interface Mp4AudioTrack {
  codec: 'aac' | 'opus'
  sampleRate: number
  channels: number
  /** AAC: the AudioSpecificConfig; Opus: unused */
  description: Uint8Array | null
  /** Opus: samples the decoder drops at the start */
  preSkip?: number
  samples: MediaSample[]
}

const VIDEO_TIMESCALE = 90_000
const MOVIE_TIMESCALE = 1000
/** samples of one track that go into one chunk of `mdat` */
const CHUNK_SECONDS = 1

type Part = Uint8Array

function concat(parts: Part[]): Uint8Array {
  const length = parts.reduce((sum, part) => sum + part.length, 0)
  const out = new Uint8Array(length)
  let offset = 0
  for (const part of parts) {
    out.set(part, offset)
    offset += part.length
  }
  return out
}

function u8(value: number): Part {
  return Uint8Array.of(value & 0xff)
}

function u16(value: number): Part {
  return Uint8Array.of((value >>> 8) & 0xff, value & 0xff)
}

function u24(value: number): Part {
  return Uint8Array.of((value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff)
}

function u32(value: number): Part {
  const out = new Uint8Array(4)
  new DataView(out.buffer).setUint32(0, value >>> 0)
  return out
}

function i16(value: number): Part {
  const out = new Uint8Array(2)
  new DataView(out.buffer).setInt16(0, value)
  return out
}

function ascii(text: string): Part {
  return Uint8Array.from(text, (char) => char.charCodeAt(0))
}

function zeros(count: number): Part {
  return new Uint8Array(count)
}

export function box(type: string, ...parts: Part[]): Uint8Array {
  const body = concat(parts)
  return concat([u32(body.length + 8), ascii(type), body])
}

function fullBox(type: string, version: number, flags: number, ...parts: Part[]): Uint8Array {
  return box(type, u8(version), u24(flags), ...parts)
}

/** The unity transformation matrix of `mvhd` and `tkhd`. */
const MATRIX = concat([
  u32(0x00010000),
  u32(0),
  u32(0),
  u32(0),
  u32(0x00010000),
  u32(0),
  u32(0),
  u32(0),
  u32(0x40000000),
])

/** Converts microsecond timestamps to `timescale` units, each sample's duration from the rounded ends (no drift). */
function sampleDurations(samples: readonly MediaSample[], timescale: number): number[] {
  const ticks = (us: number) => Math.round((us * timescale) / 1_000_000)
  return samples.map((sample, index) => {
    const end = index + 1 < samples.length ? samples[index + 1].timestamp : sample.timestamp + sample.duration
    return Math.max(0, ticks(end) - ticks(sample.timestamp))
  })
}

/** `stts`: runs of equal durations. */
function stts(durations: readonly number[]): Uint8Array {
  const runs: [number, number][] = []
  for (const duration of durations) {
    const last = runs[runs.length - 1]
    if (last != null && last[1] === duration) last[0] += 1
    else runs.push([1, duration])
  }
  return fullBox(
    'stts',
    0,
    0,
    u32(runs.length),
    ...runs.flatMap(([count, delta]) => [u32(count), u32(delta)]),
  )
}

function stss(samples: readonly MediaSample[]): Uint8Array {
  const keys = samples.flatMap((sample, index) => (sample.key ? [index + 1] : []))
  return fullBox('stss', 0, 0, u32(keys.length), ...keys.map(u32))
}

/** `stsc`: runs of chunks with the same number of samples. */
function stsc(chunkSizes: readonly number[]): Uint8Array {
  const runs: [number, number][] = []
  chunkSizes.forEach((count, index) => {
    if (runs[runs.length - 1]?.[1] !== count) runs.push([index + 1, count])
  })
  return fullBox(
    'stsc',
    0,
    0,
    u32(runs.length),
    ...runs.flatMap(([first, count]) => [u32(first), u32(count), u32(1)]),
  )
}

function stsz(samples: readonly MediaSample[]): Uint8Array {
  return fullBox(
    'stsz',
    0,
    0,
    u32(0),
    u32(samples.length),
    ...samples.map((sample) => u32(sample.data.length)),
  )
}

function chunkOffsetBox(offsets: readonly number[]): Uint8Array {
  if (offsets.every((offset) => offset < 0x1_0000_0000))
    return fullBox('stco', 0, 0, u32(offsets.length), ...offsets.map(u32))
  const entries = offsets.map((offset) =>
    concat([u32(Math.floor(offset / 0x1_0000_0000)), u32(offset % 0x1_0000_0000)]),
  )
  return fullBox('co64', 0, 0, u32(offsets.length), ...entries)
}

/** An MPEG-4 descriptor: tag, size in the four-byte form every reader accepts, body. */
function descriptor(tag: number, ...parts: Part[]): Uint8Array {
  const body = concat(parts)
  const size = body.length
  return concat([
    u8(tag),
    Uint8Array.of(
      0x80 | ((size >>> 21) & 0x7f),
      0x80 | ((size >>> 14) & 0x7f),
      0x80 | ((size >>> 7) & 0x7f),
      size & 0x7f,
    ),
    body,
  ])
}

const AAC_RATES = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350]

/** The two-byte AAC-LC AudioSpecificConfig, for encoders that don't give one. */
export function aacAudioSpecificConfig(sampleRate: number, channels: number): Uint8Array {
  const index = Math.max(0, AAC_RATES.indexOf(sampleRate))
  const value = (2 << 11) | (index << 7) | (channels << 3)
  return Uint8Array.of(value >>> 8, value & 0xff)
}

function esds(track: Mp4AudioTrack, bitrate: number): Uint8Array {
  const config = track.description ?? aacAudioSpecificConfig(track.sampleRate, track.channels)
  const decoderConfig = descriptor(
    0x04,
    u8(0x40), // Audio ISO/IEC 14496-3
    u8(0x15), // audio stream
    u24(0),
    u32(bitrate),
    u32(bitrate),
    descriptor(0x05, config),
  )
  return fullBox('esds', 0, 0, descriptor(0x03, u16(0), u8(0), decoderConfig, descriptor(0x06, u8(0x02))))
}

/** `dOps` (Opus in ISO BMFF): like OpusHead without the magic, big-endian. */
function dOps(track: Mp4AudioTrack): Uint8Array {
  return box(
    'dOps',
    u8(0),
    u8(track.channels),
    u16(track.preSkip ?? 312),
    u32(track.sampleRate),
    i16(0),
    u8(0),
  )
}

function audioSampleEntry(track: Mp4AudioTrack, bitrate: number): Uint8Array {
  const common = [
    zeros(6),
    u16(1),
    zeros(8),
    u16(track.channels),
    u16(16),
    u16(0),
    u16(0),
    u32(track.sampleRate * 0x10000),
  ]
  return track.codec === 'aac'
    ? box('mp4a', ...common, esds(track, bitrate))
    : box('Opus', ...common, dOps(track))
}

function videoSampleEntry(track: Mp4VideoTrack): Uint8Array {
  return box(
    'avc1',
    zeros(6),
    u16(1), // data reference index
    zeros(16),
    u16(track.width),
    u16(track.height),
    u32(0x00480000), // 72 dpi
    u32(0x00480000),
    u32(0),
    u16(1), // frames per sample
    zeros(32), // compressor name
    u16(0x0018), // depth
    i16(-1),
    box('avcC', track.avcC),
  )
}

interface TrackLayout {
  id: number
  kind: 'video' | 'audio'
  timescale: number
  durations: number[]
  samples: MediaSample[]
  /** samples per chunk, in order */
  chunkSizes: number[]
  /** byte offset of each chunk in the file */
  chunkOffsets: number[]
  sampleEntry: Uint8Array
}

function totalOf(values: readonly number[]): number {
  return values.reduce((sum, value) => sum + value, 0)
}

function trak(track: TrackLayout, width: number, height: number): Uint8Array {
  const mediaDuration = totalOf(track.durations)
  const movieDuration = Math.round((mediaDuration * MOVIE_TIMESCALE) / track.timescale)
  const video = track.kind === 'video'
  const tkhd = fullBox(
    'tkhd',
    0,
    3, // enabled, in movie
    u32(0),
    u32(0),
    u32(track.id),
    u32(0),
    u32(movieDuration),
    zeros(8),
    u16(0), // layer
    u16(0), // alternate group
    u16(video ? 0 : 0x0100),
    u16(0),
    MATRIX,
    u32(video ? width * 0x10000 : 0),
    u32(video ? height * 0x10000 : 0),
  )
  const mdhd = fullBox(
    'mdhd',
    0,
    0,
    u32(0),
    u32(0),
    u32(track.timescale),
    u32(mediaDuration),
    u16(0x55c4),
    u16(0),
  ) // language "und"
  const hdlr = fullBox(
    'hdlr',
    0,
    0,
    u32(0),
    ascii(video ? 'vide' : 'soun'),
    zeros(12),
    ascii(video ? 'VideoHandler' : 'SoundHandler'),
    u8(0),
  )
  const header = video ? fullBox('vmhd', 0, 1, zeros(8)) : fullBox('smhd', 0, 0, u16(0), u16(0))
  const dinf = box('dinf', fullBox('dref', 0, 0, u32(1), fullBox('url ', 0, 1)))
  const stbl = box(
    'stbl',
    fullBox('stsd', 0, 0, u32(1), track.sampleEntry),
    stts(track.durations),
    ...(video ? [stss(track.samples)] : []),
    stsc(track.chunkSizes),
    stsz(track.samples),
    chunkOffsetBox(track.chunkOffsets),
  )
  return box('trak', tkhd, box('mdia', mdhd, hdlr, box('minf', header, dinf, stbl)))
}

function moov(tracks: readonly TrackLayout[], width: number, height: number): Uint8Array {
  const duration = Math.max(
    0,
    ...tracks.map((track) => Math.round((totalOf(track.durations) * MOVIE_TIMESCALE) / track.timescale)),
  )
  const mvhd = fullBox(
    'mvhd',
    0,
    0,
    u32(0),
    u32(0),
    u32(MOVIE_TIMESCALE),
    u32(duration),
    u32(0x00010000), // rate 1.0
    u16(0x0100), // volume 1.0
    zeros(10),
    MATRIX,
    zeros(24),
    u32(tracks.length + 1),
  )
  return box('moov', mvhd, ...tracks.map((track) => trak(track, width, height)))
}

/** Groups a track's samples into chunks of about `CHUNK_SECONDS`, each with its start time. */
function chunksOf(samples: readonly MediaSample[]): { start: number; samples: MediaSample[] }[] {
  const chunks: { start: number; samples: MediaSample[] }[] = []
  for (const sample of samples) {
    const last = chunks[chunks.length - 1]
    if (last != null && sample.timestamp - last.start < CHUNK_SECONDS * 1_000_000) last.samples.push(sample)
    else chunks.push({ start: sample.timestamp, samples: [sample] })
  }
  return chunks
}

function ftyp(): Uint8Array {
  return box('ftyp', ascii('isom'), u32(0x200), ascii('isom'), ascii('iso2'), ascii('avc1'), ascii('mp41'))
}

/** The MP4 file. `bitrate` (audio, bits per second) only goes into the AAC description. */
export function buildMp4(
  video: Mp4VideoTrack,
  audio: Mp4AudioTrack | null,
  audioBitrate = 160_000,
): Uint8Array {
  const sources = [
    {
      id: 1,
      kind: 'video' as const,
      timescale: VIDEO_TIMESCALE,
      samples: video.samples,
      entry: videoSampleEntry(video),
    },
    ...(audio != null && audio.samples.length > 0
      ? [
          {
            id: 2,
            kind: 'audio' as const,
            timescale: audio.sampleRate,
            samples: audio.samples,
            entry: audioSampleEntry(audio, audioBitrate),
          },
        ]
      : []),
  ]
  // interleave the tracks' chunks by start time
  const chunks = sources
    .flatMap((source, trackIndex) => chunksOf(source.samples).map((chunk) => ({ ...chunk, trackIndex })))
    .sort((a, b) => a.start - b.start || a.trackIndex - b.trackIndex)
  const tracks: TrackLayout[] = sources.map((source) => ({
    id: source.id,
    kind: source.kind,
    timescale: source.timescale,
    durations: sampleDurations(source.samples, source.timescale),
    samples: source.samples,
    chunkSizes: [],
    chunkOffsets: [],
    sampleEntry: source.entry,
  }))
  const relativeOffsets: number[] = []
  let mdatSize = 0
  for (const chunk of chunks) {
    relativeOffsets.push(mdatSize)
    tracks[chunk.trackIndex].chunkSizes.push(chunk.samples.length)
    mdatSize += totalOf(chunk.samples.map((sample) => sample.data.length))
  }
  const head = ftyp()
  const largeMdat = mdatSize + 8 > 0xffff_ffff
  const mdatHeader = largeMdat ? 16 : 8
  const place = (moovSize: number) => {
    tracks.forEach((track) => (track.chunkOffsets = []))
    chunks.forEach((chunk, index) => {
      tracks[chunk.trackIndex].chunkOffsets.push(head.length + moovSize + mdatHeader + relativeOffsets[index])
    })
  }
  // the offsets depend on moov's size, which (stco or co64) depends on the offsets: settle it in two passes
  place(0)
  let movie = moov(tracks, video.width, video.height)
  place(movie.length)
  movie = moov(tracks, video.width, video.height)
  place(movie.length)
  movie = moov(tracks, video.width, video.height)

  const header = largeMdat
    ? concat([
        u32(1),
        ascii('mdat'),
        u32(Math.floor((mdatSize + 16) / 0x1_0000_0000)),
        u32((mdatSize + 16) % 0x1_0000_0000),
      ])
    : concat([u32(mdatSize + 8), ascii('mdat')])
  return concat([
    head,
    movie,
    header,
    ...chunks.flatMap((chunk) => chunk.samples.map((sample) => sample.data)),
  ])
}

/** Reads the boxes at one level: type, start and size (for tests and checks). */
export function listBoxes(
  bytes: Uint8Array,
  start = 0,
  end = bytes.length,
): { type: string; start: number; size: number }[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const boxes: { type: string; start: number; size: number }[] = []
  let offset = start
  while (offset + 8 <= end) {
    let size = view.getUint32(offset)
    const type = String.fromCharCode(...bytes.subarray(offset + 4, offset + 8))
    if (size === 1) size = view.getUint32(offset + 8) * 0x1_0000_0000 + view.getUint32(offset + 12)
    if (size < 8) break
    boxes.push({ type, start: offset, size })
    offset += size
  }
  return boxes
}
