/**
 * Synthetic guitar clips for the listening tests (Big win 37): plucked strings
 * (Karplus–Strong, a seeded noise burst through a delay line with a low-pass), mixed into
 * one track at given times, with optional background noise. Deterministic.
 */

export const SAMPLE_RATE = 44100

export function seededRandom(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 2 ** 32
  }
}

export function midiFrequency(pitch: number): number {
  return 440 * 2 ** ((pitch - 69) / 12)
}

export interface Pluck {
  /** seconds from the clip start */
  time: number
  /** MIDI pitches struck together (a strum spreads them over `strum` seconds) */
  pitches: number[]
  strum?: number
  /** peak level, default 0.3 per string */
  level?: number
  /** seconds at which the string is stopped (the next note fretted on it); rings on otherwise */
  stopAt?: number
}

/** Each single note stops when the next one starts: a riff on one string. */
export function onOneString(plucks: Pluck[]): Pluck[] {
  return plucks.map((pluck, index) =>
    pluck.pitches.length === 1 && plucks[index + 1] != null
      ? { ...pluck, stopAt: plucks[index + 1].time }
      : pluck,
  )
}

/** One plucked string, `seconds` long. */
export function pluckString(pitch: number, seconds: number, random: () => number, level = 0.3): Float32Array {
  const length = Math.round(seconds * SAMPLE_RATE)
  const out = new Float32Array(length)
  const period = SAMPLE_RATE / midiFrequency(pitch)
  const delay = Math.max(2, Math.floor(period))
  // fractional delay by a one-sample all-pass would be exact; linear interpolation is close enough
  const fraction = period - delay
  const line = new Float32Array(delay + 1)
  // the string's shape when the pick lets go: a triangle peaking at the pick position (a fifth
  // of the way along: harmonics fall off as 1/n², as on a real string), plus a little noise
  const pick = 0.2 * line.length
  let mean = 0
  for (let index = 0; index < line.length; index += 1) {
    const shape = index < pick ? index / pick : (line.length - index) / (line.length - pick)
    line[index] = (shape + 0.1 * (random() * 2 - 1)) * level
    mean += line[index] / line.length
  }
  for (let index = 0; index < line.length; index += 1) line[index] -= mean
  let at = 0
  let last = 0
  for (let index = 0; index < length; index += 1) {
    const current = line[at]
    const next = line[(at + 1) % line.length]
    const sample = current + fraction * (next - current)
    out[index] = sample
    // averaging = the string's damping; 0.996 = how long it rings
    line[at] = 0.996 * 0.5 * (sample + last)
    last = sample
    at = (at + 1) % line.length
  }
  return out
}

export function renderClip(
  plucks: readonly Pluck[],
  seconds: number,
  options: { seed?: number; noise?: number } = {},
): Float32Array {
  const random = seededRandom(options.seed ?? 1)
  const out = new Float32Array(Math.round(seconds * SAMPLE_RATE))
  for (const pluck of plucks) {
    pluck.pitches.forEach((pitch, index) => {
      const start = Math.round((pluck.time + (pluck.strum ?? 0) * index) * SAMPLE_RATE)
      const tone = pluckString(pitch, Math.max(0.05, seconds - start / SAMPLE_RATE), random, pluck.level)
      if (pluck.stopAt != null) {
        // a 10 ms fade from the stop on
        const stop = Math.round(pluck.stopAt * SAMPLE_RATE) - start
        for (let sample = Math.max(0, stop); sample < tone.length; sample += 1) {
          tone[sample] *= Math.max(0, 1 - (sample - stop) / (0.01 * SAMPLE_RATE))
        }
      }
      for (let sample = 0; sample < tone.length && start + sample < out.length; sample += 1) {
        out[start + sample] += tone[sample]
      }
    })
  }
  const noise = options.noise ?? 0
  if (noise > 0) for (let index = 0; index < out.length; index += 1) out[index] += (random() * 2 - 1) * noise
  return out
}

/** Feeds a clip to a detector in worklet-sized messages (1024 frames), starting at `startFrame`. */
export function feed<T>(
  clip: Float32Array,
  push: (block: Float32Array, frame: number) => T[],
  startFrame = 0,
  block = 1024,
): T[] {
  const found: T[] = []
  for (let at = 0; at < clip.length; at += block)
    found.push(...push(clip.subarray(at, at + block), startFrame + at))
  return found
}
