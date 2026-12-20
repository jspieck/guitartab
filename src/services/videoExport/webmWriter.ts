import type { MediaSample } from './webCodecs'

/**
 * A WebM file (Matroska subset) from encoded samples: EBML header, then a Segment with a
 * SeekHead, Info, Tracks (VP9 or VP8 video, Opus audio), Clusters of SimpleBlocks (a new
 * cluster at every video key frame, or when the block timecodes would overflow) and Cues
 * (each cluster's position, so players can seek). Timecodes in milliseconds. Pure.
 */

export interface WebmVideoTrack {
  codec: 'vp9' | 'vp8'
  width: number
  height: number
  samples: MediaSample[]
}

export interface WebmAudioTrack {
  sampleRate: number
  channels: number
  /** the OpusHead record (CodecPrivate) */
  opusHead: Uint8Array
  /** nanoseconds the decoder drops at the start (the Opus pre-skip) */
  codecDelay: number
  samples: MediaSample[]
}

type Part = Uint8Array

const ID = {
  EBML: 0x1a45dfa3,
  EBMLVersion: 0x4286,
  EBMLReadVersion: 0x42f7,
  EBMLMaxIDLength: 0x42f2,
  EBMLMaxSizeLength: 0x42f3,
  DocType: 0x4282,
  DocTypeVersion: 0x4287,
  DocTypeReadVersion: 0x4285,
  Segment: 0x18538067,
  SeekHead: 0x114d9b74,
  Seek: 0x4dbb,
  SeekID: 0x53ab,
  SeekPosition: 0x53ac,
  Info: 0x1549a966,
  TimecodeScale: 0x2ad7b1,
  Duration: 0x4489,
  MuxingApp: 0x4d80,
  WritingApp: 0x5741,
  Tracks: 0x1654ae6b,
  TrackEntry: 0xae,
  TrackNumber: 0xd7,
  TrackUID: 0x73c5,
  TrackType: 0x83,
  FlagLacing: 0x9c,
  CodecID: 0x86,
  CodecPrivate: 0x63a2,
  CodecDelay: 0x56aa,
  SeekPreRoll: 0x56bb,
  Video: 0xe0,
  PixelWidth: 0xb0,
  PixelHeight: 0xba,
  Audio: 0xe1,
  SamplingFrequency: 0xb5,
  Channels: 0x9f,
  Cluster: 0x1f43b675,
  Timecode: 0xe7,
  SimpleBlock: 0xa3,
  Cues: 0x1c53bb6b,
  CuePoint: 0xbb,
  CueTime: 0xb3,
  CueTrackPositions: 0xb7,
  CueTrack: 0xf7,
  CueClusterPosition: 0xf1,
} as const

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

function idBytes(id: number): Part {
  const bytes: number[] = []
  for (let value = id; value > 0; value = Math.floor(value / 256)) bytes.unshift(value & 0xff)
  return Uint8Array.from(bytes)
}

/** An EBML variable-length size: the shortest form, or `length` bytes when given. */
export function vint(value: number, length?: number): Part {
  let size = length ?? 1
  if (length == null) while (value >= 2 ** (7 * size) - 1) size += 1
  const out = new Uint8Array(size)
  let rest = value
  for (let i = size - 1; i >= 0; i -= 1) {
    out[i] = rest % 256
    rest = Math.floor(rest / 256)
  }
  out[0] |= 0x80 >> (size - 1)
  return out
}

function element(id: number, ...parts: Part[]): Uint8Array {
  const body = concat(parts)
  return concat([idBytes(id), vint(body.length), body])
}

/** An unsigned integer in the fewest bytes, or exactly `length`. */
function uintBytes(value: number, length?: number): Part {
  const bytes: number[] = []
  for (let rest = value; rest > 0; rest = Math.floor(rest / 256)) bytes.unshift(rest % 256)
  if (bytes.length === 0) bytes.push(0)
  while (length != null && bytes.length < length) bytes.unshift(0)
  return Uint8Array.from(bytes)
}

function uint(id: number, value: number, length?: number): Uint8Array {
  return element(id, uintBytes(value, length))
}

function float(id: number, value: number): Uint8Array {
  const out = new Uint8Array(8)
  new DataView(out.buffer).setFloat64(0, value)
  return element(id, out)
}

function text(id: number, value: string): Uint8Array {
  return element(id, new TextEncoder().encode(value))
}

function ebmlHeader(): Uint8Array {
  return element(
    ID.EBML,
    uint(ID.EBMLVersion, 1),
    uint(ID.EBMLReadVersion, 1),
    uint(ID.EBMLMaxIDLength, 4),
    uint(ID.EBMLMaxSizeLength, 8),
    text(ID.DocType, 'webm'),
    uint(ID.DocTypeVersion, 4),
    uint(ID.DocTypeReadVersion, 2),
  )
}

function tracks(video: WebmVideoTrack, audio: WebmAudioTrack | null): Uint8Array {
  const videoEntry = element(
    ID.TrackEntry,
    uint(ID.TrackNumber, 1),
    uint(ID.TrackUID, 1),
    uint(ID.TrackType, 1),
    uint(ID.FlagLacing, 0),
    text(ID.CodecID, video.codec === 'vp9' ? 'V_VP9' : 'V_VP8'),
    element(ID.Video, uint(ID.PixelWidth, video.width), uint(ID.PixelHeight, video.height)),
  )
  const audioEntry =
    audio == null
      ? new Uint8Array(0)
      : element(
          ID.TrackEntry,
          uint(ID.TrackNumber, 2),
          uint(ID.TrackUID, 2),
          uint(ID.TrackType, 2),
          uint(ID.FlagLacing, 0),
          text(ID.CodecID, 'A_OPUS'),
          element(ID.CodecPrivate, audio.opusHead),
          uint(ID.CodecDelay, audio.codecDelay),
          uint(ID.SeekPreRoll, 80_000_000),
          element(ID.Audio, float(ID.SamplingFrequency, audio.sampleRate), uint(ID.Channels, audio.channels)),
        )
  return element(ID.Tracks, videoEntry, audioEntry)
}

interface Block {
  track: number
  /** milliseconds */
  time: number
  key: boolean
  data: Uint8Array
}

function simpleBlock(block: Block, clusterTime: number): Uint8Array {
  const relative = new Uint8Array(2)
  new DataView(relative.buffer).setInt16(0, block.time - clusterTime)
  return element(ID.SimpleBlock, vint(block.track), relative, Uint8Array.of(block.key ? 0x80 : 0), block.data)
}

/** Clusters: a new one at each video key frame, and before a block would be 32 s past the cluster start. */
function clusters(blocks: readonly Block[]): { time: number; bytes: Uint8Array }[] {
  const groups: { time: number; blocks: Block[] }[] = []
  for (const block of blocks) {
    const last = groups[groups.length - 1]
    const newCluster =
      last == null ||
      (block.track === 1 && block.key) ||
      block.time - last.time > 30_000 ||
      block.time < last.time
    if (newCluster) groups.push({ time: block.time, blocks: [block] })
    else last.blocks.push(block)
  }
  return groups.map((group) => ({
    time: group.time,
    bytes: element(
      ID.Cluster,
      uint(ID.Timecode, group.time),
      ...group.blocks.map((block) => simpleBlock(block, group.time)),
    ),
  }))
}

/** A SeekHead entry with an 8-byte position, so its size doesn't depend on the value. */
function seek(id: number, position: number): Uint8Array {
  return element(ID.Seek, element(ID.SeekID, idBytes(id)), uint(ID.SeekPosition, position, 8))
}

function toBlocks(samples: readonly MediaSample[], track: number): Block[] {
  return samples.map((sample) => ({
    track,
    time: Math.round(sample.timestamp / 1000),
    key: sample.key,
    data: sample.data,
  }))
}

export function buildWebm(video: WebmVideoTrack, audio: WebmAudioTrack | null): Uint8Array {
  const blocks = [...toBlocks(video.samples, 1), ...(audio == null ? [] : toBlocks(audio.samples, 2))]
    // video first at equal times, so a cluster starts with its key frame
    .sort((a, b) => a.time - b.time || a.track - b.track)
  const lastVideo = video.samples[video.samples.length - 1]
  const lastAudio = audio?.samples[audio.samples.length - 1]
  const durationMs = Math.max(
    lastVideo == null ? 0 : (lastVideo.timestamp + lastVideo.duration) / 1000,
    lastAudio == null ? 0 : (lastAudio.timestamp + lastAudio.duration) / 1000,
  )
  const info = element(
    ID.Info,
    uint(ID.TimecodeScale, 1_000_000),
    float(ID.Duration, durationMs),
    text(ID.MuxingApp, 'SereneTab'),
    text(ID.WritingApp, 'SereneTab'),
  )
  const trackBytes = tracks(video, audio)
  const clusterList = clusters(blocks)

  const seekHeadSize = element(ID.SeekHead, seek(ID.Info, 0), seek(ID.Tracks, 0), seek(ID.Cues, 0)).length
  const infoPosition = seekHeadSize
  const tracksPosition = infoPosition + info.length
  let position = tracksPosition + trackBytes.length
  const cuePoints: Uint8Array[] = []
  for (const cluster of clusterList) {
    cuePoints.push(
      element(
        ID.CuePoint,
        uint(ID.CueTime, cluster.time),
        element(ID.CueTrackPositions, uint(ID.CueTrack, 1), uint(ID.CueClusterPosition, position)),
      ),
    )
    position += cluster.bytes.length
  }
  const cues = element(ID.Cues, ...cuePoints)
  const seekHead = element(
    ID.SeekHead,
    seek(ID.Info, infoPosition),
    seek(ID.Tracks, tracksPosition),
    seek(ID.Cues, position),
  )
  const segment = element(
    ID.Segment,
    seekHead,
    info,
    trackBytes,
    ...clusterList.map((cluster) => cluster.bytes),
    cues,
  )
  return concat([ebmlHeader(), segment])
}

/** Reads the elements at one level: id, start of the body and its size (for tests and checks). */
export function listElements(
  bytes: Uint8Array,
  start = 0,
  end = bytes.length,
): { id: number; body: number; size: number }[] {
  const out: { id: number; body: number; size: number }[] = []
  let offset = start
  const readVint = (at: number, keepMarker: boolean): { value: number; length: number } => {
    const first = bytes[at]
    let length = 1
    while (length <= 8 && (first & (0x80 >> (length - 1))) === 0) length += 1
    let value = keepMarker ? first : first & ((0x80 >> (length - 1)) - 1)
    for (let i = 1; i < length; i += 1) value = value * 256 + bytes[at + i]
    return { value, length }
  }
  while (offset < end) {
    const id = readVint(offset, true)
    const size = readVint(offset + id.length, false)
    const body = offset + id.length + size.length
    out.push({ id: id.value, body, size: size.value })
    offset = body + size.value
  }
  return out
}
