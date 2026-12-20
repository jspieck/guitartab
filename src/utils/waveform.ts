/**
 * A recording's waveform for drawing (Big win 27): the peak level per short slice, kept once
 * at a fine resolution and drawn at any zoom by taking the maximum over the slices a pixel
 * covers. Pure.
 */

/** Slices per second kept. */
export const PEAKS_PER_SECOND = 200

/** Peak absolute level (0…1) per slice of `sampleRate / PEAKS_PER_SECOND` samples, all channels. */
export function computePeaks(channels: readonly Float32Array[], sampleRate: number): Float32Array {
  const length = channels[0]?.length ?? 0
  const slice = Math.max(1, Math.round(sampleRate / PEAKS_PER_SECOND))
  const peaks = new Float32Array(Math.ceil(length / slice))
  for (const channel of channels) {
    for (let p = 0; p < peaks.length; p += 1) {
      let peak = peaks[p]
      const end = Math.min(length, (p + 1) * slice)
      for (let i = p * slice; i < end; i += 1) {
        const value = Math.abs(channel[i])
        if (value > peak) peak = value
      }
      peaks[p] = Math.min(1, peak)
    }
  }
  return peaks
}

/** The highest peak between two times (seconds); 0 outside the recording. */
export function peakBetween(peaks: Float32Array, from: number, to: number): number {
  const start = Math.max(0, Math.floor(from * PEAKS_PER_SECOND))
  const end = Math.min(peaks.length, Math.max(start + 1, Math.ceil(to * PEAKS_PER_SECOND)))
  let peak = 0
  for (let i = start; i < end; i += 1) if (peaks[i] > peak) peak = peaks[i]
  return peak
}

/**
 * Where the music starts (seconds): the first slice louder than `thresholdDb` below the
 * recording's loudest, a little before it so the attack isn't cut. 0 for silence.
 */
export function firstSound(peaks: Float32Array, thresholdDb = -30): number {
  let loudest = 0
  for (const peak of peaks) if (peak > loudest) loudest = peak
  if (loudest === 0) return 0
  const threshold = loudest * 10 ** (thresholdDb / 20)
  const index = peaks.findIndex((peak) => peak >= threshold)
  return Math.max(0, (index - 2) / PEAKS_PER_SECOND)
}
