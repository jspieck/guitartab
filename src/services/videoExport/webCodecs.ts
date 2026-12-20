/**
 * The parts of WebCodecs the video export uses (TypeScript 4.9's DOM types don't have them),
 * and which codecs this browser can encode. MP4 carries H.264 with AAC (Opus where the
 * browser has no AAC encoder); WebM carries VP9 (or VP8) with Opus.
 */

export interface EncodedChunk {
  readonly type: 'key' | 'delta'
  /** microseconds */
  readonly timestamp: number
  readonly duration: number | null
  readonly byteLength: number
  copyTo(destination: Uint8Array): void
}

export interface ChunkMetadata {
  decoderConfig?: { description?: ArrayBuffer | ArrayBufferView }
}

interface EncoderInit {
  output: (chunk: EncodedChunk, metadata?: ChunkMetadata) => void
  error: (error: Error) => void
}

export interface VideoEncoderConfig {
  codec: string
  width: number
  height: number
  bitrate?: number
  framerate?: number
  latencyMode?: 'quality' | 'realtime'
  avc?: { format: 'avc' | 'annexb' }
}

export interface AudioEncoderConfig {
  codec: string
  sampleRate: number
  numberOfChannels: number
  bitrate?: number
  aac?: { format: 'aac' | 'adts' }
}

export interface VideoFrameLike {
  close(): void
}

export interface AudioDataLike {
  close(): void
}

interface Encoder<Config, Data> {
  readonly state: 'unconfigured' | 'configured' | 'closed'
  readonly encodeQueueSize: number
  configure(config: Config): void
  encode(data: Data, options?: { keyFrame?: boolean }): void
  flush(): Promise<void>
  close(): void
}

export type VideoEncoderLike = Encoder<VideoEncoderConfig, VideoFrameLike>
export type AudioEncoderLike = Encoder<AudioEncoderConfig, AudioDataLike>

interface EncoderClass<Config, Data> {
  new (init: EncoderInit): Encoder<Config, Data>
  isConfigSupported(config: Config): Promise<{ supported?: boolean }>
}

export interface WebCodecs {
  VideoEncoder?: EncoderClass<VideoEncoderConfig, VideoFrameLike>
  AudioEncoder?: EncoderClass<AudioEncoderConfig, AudioDataLike>
  VideoFrame?: new (
    source: CanvasImageSource,
    init: { timestamp: number; duration?: number },
  ) => VideoFrameLike
  AudioData?: new (init: {
    format: 'f32-planar'
    sampleRate: number
    numberOfFrames: number
    numberOfChannels: number
    timestamp: number
    data: Float32Array
  }) => AudioDataLike
}

export const webCodecs = globalThis as unknown as WebCodecs

export type VideoContainer = 'mp4' | 'webm'

export interface CodecChoice {
  container: VideoContainer
  /** WebCodecs codec string of the video track */
  video: string
  videoKind: 'avc' | 'vp9' | 'vp8'
  audio: 'aac' | 'opus'
}

export const VIDEO_SAMPLE_RATE = 48000

/** H.264 High (then Main, Baseline) at a level that fits the frame size. */
function avcCandidates(width: number, height: number): string[] {
  const level = width * height > 1280 * 720 ? '28' : '1f' // 4.0 or 3.1
  return [`avc1.6400${level}`, `avc1.4d00${level}`, `avc1.42e0${level}`]
}

function vp9Candidates(width: number, height: number): string[] {
  return [width * height > 1280 * 720 ? 'vp09.00.40.08' : 'vp09.00.31.08']
}

async function firstSupportedVideo(codecs: string[], width: number, height: number): Promise<string | null> {
  const VideoEncoder = webCodecs.VideoEncoder
  if (VideoEncoder == null) return null
  for (const codec of codecs) {
    try {
      const result = await VideoEncoder.isConfigSupported({
        codec,
        width,
        height,
        bitrate: 4_000_000,
        framerate: 30,
      })
      if (result.supported === true) return codec
    } catch {
      // not this one
    }
  }
  return null
}

async function audioSupported(codec: string): Promise<boolean> {
  const AudioEncoder = webCodecs.AudioEncoder
  if (AudioEncoder == null) return false
  try {
    const config = { codec, sampleRate: VIDEO_SAMPLE_RATE, numberOfChannels: 2, bitrate: 160_000 }
    return (await AudioEncoder.isConfigSupported(config)).supported === true
  } catch {
    return false
  }
}

/** The codecs for `container` at this frame size, or null when the browser can't make that file. */
export async function codecsFor(
  container: VideoContainer,
  width: number,
  height: number,
): Promise<CodecChoice | null> {
  if (webCodecs.VideoFrame == null || webCodecs.AudioData == null) return null
  if (container === 'mp4') {
    const video = await firstSupportedVideo(avcCandidates(width, height), width, height)
    if (video == null) return null
    if (await audioSupported('mp4a.40.2')) return { container, video, videoKind: 'avc', audio: 'aac' }
    if (await audioSupported('opus')) return { container, video, videoKind: 'avc', audio: 'opus' }
    return null
  }
  if (!(await audioSupported('opus'))) return null
  const vp9 = await firstSupportedVideo(vp9Candidates(width, height), width, height)
  if (vp9 != null) return { container, video: vp9, videoKind: 'vp9', audio: 'opus' }
  const vp8 = await firstSupportedVideo(['vp8'], width, height)
  return vp8 == null ? null : { container, video: vp8, videoKind: 'vp8', audio: 'opus' }
}

export function descriptionBytes(metadata: ChunkMetadata | undefined): Uint8Array | null {
  const description = metadata?.decoderConfig?.description
  if (description == null) return null
  return description instanceof ArrayBuffer
    ? new Uint8Array(description.slice(0))
    : new Uint8Array(
        description.buffer.slice(description.byteOffset, description.byteOffset + description.byteLength),
      )
}

/** One encoded sample, as the muxers take it. */
export interface MediaSample {
  data: Uint8Array
  /** microseconds from the start */
  timestamp: number
  /** microseconds */
  duration: number
  key: boolean
}

export function sampleOf(chunk: EncodedChunk, fallbackDuration: number): MediaSample {
  const data = new Uint8Array(chunk.byteLength)
  chunk.copyTo(data)
  return {
    data,
    timestamp: chunk.timestamp,
    duration: chunk.duration ?? fallbackDuration,
    key: chunk.type === 'key',
  }
}
