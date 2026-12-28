import type { Separator } from 'unblend'

/**
 * Splits a band recording into its instruments: Demucs (`htdemucs_6s`) through `unblend`, in the
 * browser, on the graphics card where there is one. The model is downloaded from Hugging Face on
 * first use and stays in the browser's cache; the recording isn't sent anywhere.
 *
 * The model's licence is unclear and probably non-commercial (HANDOVER 3.75): fine for the trial,
 * to be settled before a release.
 */
const MODEL = 'htdemucs_6s'
/** Bytes / 1,000,000, for the dialog. */
export const SPLIT_DOWNLOAD_MB = 56
const SPLIT_RATE = 44100

export type SplitStep = 'downloading' | 'preparing' | 'splitting'

/** Mono recordings of the parts, at the rate asked for. */
export interface SplitRecording {
  bass: Float32Array
  /** what the model takes for guitar */
  guitar: Float32Array
  /** guitar, piano and everything else that isn't bass, drums or voice */
  melody: Float32Array
}

export async function resampled(source: AudioBuffer, channels: number, rate: number): Promise<AudioBuffer> {
  const length = Math.max(1, Math.ceil(source.duration * rate))
  const context = new OfflineAudioContext(channels, length, rate)
  const node = context.createBufferSource()
  node.buffer = source
  node.connect(context.destination)
  node.start()
  return context.startRendering()
}

/** Mono, at another rate. */
export async function monoAt(source: AudioBuffer, rate: number): Promise<Float32Array> {
  return (await resampled(source, 1, rate)).getChannelData(0) as Float32Array
}

/** Adds up interleaved stereo stems. */
function mixed(stems: readonly Float32Array[]): AudioBuffer {
  const length = stems[0].length / 2
  const buffer = new AudioBuffer({ length, numberOfChannels: 2, sampleRate: SPLIT_RATE })
  for (const channel of [0, 1]) {
    const data = buffer.getChannelData(channel)
    for (const stem of stems) for (let i = 0; i < length; i += 1) data[i] += stem[2 * i + channel]
  }
  return buffer
}

export async function splitRecording(
  recording: AudioBuffer,
  rate: number,
  signal: AbortSignal,
  onProgress: (step: SplitStep, fraction: number) => void,
): Promise<SplitRecording> {
  const { Separator: Loader } = await import('unblend')
  const input = recording.sampleRate === SPLIT_RATE ? recording : await resampled(recording, 2, SPLIT_RATE)
  signal.throwIfAborted()
  onProgress('downloading', 0)
  let separator: Separator | null = null
  try {
    separator = await Loader.load(MODEL, {
      precision: 'fp16',
      signal,
      onProgress: (phase, loaded, total) =>
        phase === 'download'
          ? onProgress('downloading', total > 0 ? loaded / total : 0)
          : onProgress('preparing', 0),
    })
    const { stems } = await separator.separate(input, {
      // One pass from the start: the random shifts of the default gain little and never repeat.
      shifts: 0,
      signal,
      onProgress: ({ fraction }) => onProgress('splitting', fraction),
    })
    const [bass, guitar, melody] = await Promise.all([
      monoAt(mixed([stems.bass]), rate),
      monoAt(mixed([stems.guitar]), rate),
      monoAt(mixed([stems.guitar, stems.piano, stems.other]), rate),
    ])
    return { bass, guitar, melody }
  } finally {
    await separator?.unload()
  }
}
