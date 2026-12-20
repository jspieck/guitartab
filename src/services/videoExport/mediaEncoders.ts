import {
  descriptionBytes,
  sampleOf,
  VIDEO_SAMPLE_RATE,
  webCodecs,
  type AudioEncoderConfig,
  type MediaSample,
  type VideoEncoderConfig,
  type VideoEncoderLike,
} from './webCodecs'

/**
 * The browser's encoders (WebCodecs) driven for the video export: the whole audio at once,
 * the frames one by one as they are drawn. Both give samples the muxers take.
 */

export interface EncodedTrack {
  samples: MediaSample[]
  /** the decoder description (avcC, AudioSpecificConfig, OpusHead) */
  description: Uint8Array | null
}

export const AUDIO_BITRATE = 192_000
/** frames per AudioData handed to the encoder */
const AUDIO_CHUNK = 4800

function yieldToPage(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0))
}

export async function encodeAudio(
  channels: readonly Float32Array[],
  codec: 'aac' | 'opus',
  options: { signal?: AbortSignal; onProgress?: (fraction: number) => void } = {},
): Promise<EncodedTrack> {
  const { AudioEncoder, AudioData } = webCodecs
  if (AudioEncoder == null || AudioData == null) throw new Error('This browser has no audio encoder.')
  const samples: MediaSample[] = []
  let description: Uint8Array | null = null
  let failure: unknown = null
  const encoder = new AudioEncoder({
    output: (chunk, metadata) => {
      samples.push(sampleOf(chunk, codec === 'aac' ? (1024 / VIDEO_SAMPLE_RATE) * 1e6 : 20_000))
      description ??= descriptionBytes(metadata)
    },
    error: (error) => {
      failure = error
    },
  })
  const config: AudioEncoderConfig = {
    codec: codec === 'aac' ? 'mp4a.40.2' : 'opus',
    sampleRate: VIDEO_SAMPLE_RATE,
    numberOfChannels: channels.length,
    bitrate: AUDIO_BITRATE,
    ...(codec === 'aac' ? { aac: { format: 'aac' as const } } : {}),
  }
  encoder.configure(config)
  const frames = channels[0]?.length ?? 0
  try {
    for (let first = 0; first < frames; first += AUDIO_CHUNK) {
      options.signal?.throwIfAborted()
      if (failure != null) throw failure
      const count = Math.min(AUDIO_CHUNK, frames - first)
      const planar = new Float32Array(count * channels.length)
      channels.forEach((data, channel) => planar.set(data.subarray(first, first + count), channel * count))
      const audio = new AudioData({
        format: 'f32-planar',
        sampleRate: VIDEO_SAMPLE_RATE,
        numberOfFrames: count,
        numberOfChannels: channels.length,
        timestamp: Math.round((first / VIDEO_SAMPLE_RATE) * 1_000_000),
        data: planar,
      })
      encoder.encode(audio)
      audio.close()
      if (encoder.encodeQueueSize > 8) await yieldToPage()
      options.onProgress?.(first / frames)
    }
    await encoder.flush()
    if (failure != null) throw failure
  } finally {
    if (encoder.state !== 'closed') encoder.close()
  }
  samples.sort((a, b) => a.timestamp - b.timestamp)
  return { samples, description }
}

/** A video encoder that takes canvas frames in order. */
export class FrameEncoder {
  private readonly encoder: VideoEncoderLike

  private readonly samples: MediaSample[] = []

  private description: Uint8Array | null = null

  private failure: unknown = null

  constructor(
    private readonly config: VideoEncoderConfig,
    private readonly frameDuration: number,
  ) {
    const { VideoEncoder } = webCodecs
    if (VideoEncoder == null) throw new Error('This browser has no video encoder.')
    this.encoder = new VideoEncoder({
      output: (chunk, metadata) => {
        this.samples.push(sampleOf(chunk, frameDuration))
        this.description ??= descriptionBytes(metadata)
      },
      error: (error) => {
        this.failure = error
      },
    })
    this.encoder.configure(config)
  }

  /** Encodes what `canvas` shows now as the frame at `timestamp` (µs); waits while the encoder is behind. */
  async add(canvas: HTMLCanvasElement, timestamp: number, keyFrame: boolean): Promise<void> {
    if (this.failure != null) throw this.failure
    const { VideoFrame } = webCodecs
    if (VideoFrame == null) throw new Error('This browser has no video encoder.')
    const frame = new VideoFrame(canvas, { timestamp, duration: this.frameDuration })
    this.encoder.encode(frame, { keyFrame })
    frame.close()
    while (this.encoder.encodeQueueSize > 4) await yieldToPage()
  }

  async finish(): Promise<EncodedTrack> {
    await this.encoder.flush()
    if (this.failure != null) throw this.failure
    this.close()
    return { samples: this.samples.sort((a, b) => a.timestamp - b.timestamp), description: this.description }
  }

  close(): void {
    if (this.encoder.state !== 'closed') this.encoder.close()
  }
}
