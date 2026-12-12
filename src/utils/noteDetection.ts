import { detectPitch, frequencyToMidi, midiToFrequency } from './pitchDetection'
import type { PlayedOnset } from './performanceScore'

/**
 * Hearing notes in microphone input (Big win 37): where a note starts (onsets, from the rise
 * of the high-passed signal's energy, which a pick or a finger makes) and what it is (the
 * tuner's YIN for single notes, a chroma vector for chords). Pure, so synthetic and recorded
 * clips test it in node; `services/listening/micInput.ts` feeds it from an AudioWorklet.
 */

export interface OnsetOptions {
  /** samples per analysis step (5.8 ms at 44.1 kHz) */
  hop: number
  /** rise in dB over the quietest of the last steps that counts as a new note */
  riseDb: number
  /** quieter steps (dB of the high-passed signal) are never a note, whatever the rise */
  floorDb: number
  /** seconds after an onset in which no other one is reported */
  refractory: number
}

export const DEFAULT_ONSET: OnsetOptions = { hop: 256, riseDb: 9, floorDb: -52, refractory: 0.07 }

/** Steps looked back for the quiet level a rise is measured from (~35 ms). */
const LOOK_BACK = 6

/**
 * Feeds blocks of samples (any length) and reports the frames at which notes start. Frames
 * are absolute (the AudioContext's sample frames), so the times line up with playback.
 */
export class OnsetDetector {
  private readonly options: OnsetOptions
  private readonly refractoryFrames: number
  private readonly history: number[] = []
  /** samples of the step being collected and the high-pass filter's last input */
  private step: Float32Array
  private filled = 0
  private stepStart = 0
  private previous = 0
  private lastOnset = -Infinity
  /** quiet level the noise sits at, followed slowly, so a noisy input needs a bigger rise */
  private noiseDb = -90
  /** last step's level, for the meter */
  levelDb = -90

  constructor(sampleRate: number, options: Partial<OnsetOptions> = {}) {
    this.options = { ...DEFAULT_ONSET, ...options }
    this.refractoryFrames = Math.round(this.options.refractory * sampleRate)
    this.step = new Float32Array(this.options.hop)
  }

  /** Samples starting at absolute frame `frame`; returns the onset frames found in them. */
  push(samples: Float32Array, frame: number): number[] {
    const onsets: number[] = []
    if (this.filled > 0 && frame !== this.stepStart + this.filled) this.filled = 0 // a gap: start over
    for (let index = 0; index < samples.length; index += 1) {
      if (this.filled === 0) this.stepStart = frame + index
      this.step[this.filled] = samples[index]
      this.filled += 1
      if (this.filled === this.options.hop) {
        const onset = this.analyseStep()
        if (onset != null) onsets.push(onset)
        this.filled = 0
      }
    }
    return onsets
  }

  private analyseStep(): number | null {
    let energy = 0
    let peak = 0
    let peakAt = 0
    for (let index = 0; index < this.step.length; index += 1) {
      const highPassed = this.step[index] - this.previous
      this.previous = this.step[index]
      energy += highPassed * highPassed
      if (Math.abs(highPassed) > peak) {
        peak = Math.abs(highPassed)
        peakAt = index
      }
    }
    const db = 10 * Math.log10(energy / this.step.length + 1e-12)
    this.levelDb = db
    const quiet = Math.min(...this.history, db)
    const settled = this.history.length === LOOK_BACK
    this.history.push(db)
    if (this.history.length > LOOK_BACK) this.history.shift()
    // the noise floor follows quiet steps quickly and loud ones slowly
    this.noiseDb = db < this.noiseDb ? db : this.noiseDb + Math.min(0.05, db - this.noiseDb)
    const floor = Math.max(this.options.floorDb, this.noiseDb + 12)
    if (!settled || db < floor || db - quiet < this.options.riseDb) return null
    const at = this.stepStart + Math.max(0, peakAt - 32)
    if (at - this.lastOnset < this.refractoryFrames) return null
    this.lastOnset = at
    return at
  }
}

/** In-place radix-2 FFT (`real.length` a power of two). */
export function fft(real: Float64Array, imag: Float64Array): void {
  const size = real.length
  for (let index = 1, swap = 0; index < size; index += 1) {
    let bit = size >> 1
    for (; swap & bit; bit >>= 1) swap ^= bit
    swap ^= bit
    if (index < swap) {
      ;[real[index], real[swap]] = [real[swap], real[index]]
      ;[imag[index], imag[swap]] = [imag[swap], imag[index]]
    }
  }
  for (let length = 2; length <= size; length <<= 1) {
    const angle = (-2 * Math.PI) / length
    const stepReal = Math.cos(angle)
    const stepImag = Math.sin(angle)
    for (let start = 0; start < size; start += length) {
      let wReal = 1
      let wImag = 0
      for (let offset = 0; offset < length / 2; offset += 1) {
        const a = start + offset
        const b = a + length / 2
        const tReal = real[b] * wReal - imag[b] * wImag
        const tImag = real[b] * wImag + imag[b] * wReal
        real[b] = real[a] - tReal
        imag[b] = imag[a] - tImag
        real[a] += tReal
        imag[a] += tImag
        const nextReal = wReal * stepReal - wImag * stepImag
        wImag = wReal * stepImag + wImag * stepReal
        wReal = nextReal
      }
    }
  }
}

/** Spectral peaks looked at: below a bass's low E up to well into the harmonics. */
const PEAK_LOW = 38
const PEAK_HIGH = 4000
/** Spectral peaks weaker than this share of the strongest are left out. */
const PEAK_FLOOR = 0.02
/** Notes looked for: E1 (bass) to C7. */
const LOWEST_NOTE = 28
const HIGHEST_NOTE = 96
const HARMONICS = 10
/** How far (semitones) a peak may sit from a harmonic and still belong to it (strings are a bit sharp up high). */
const HARMONIC_TOLERANCE = 0.4
/** A further note has to be this strong compared with the first one found. */
const NOTE_FLOOR = 0.15
const MAX_NOTES = 6

interface Peak {
  frequency: number
  magnitude: number
}

/** The magnitudes of a Hann-windowed spectrum of the largest power-of-two start of `samples`. */
export function magnitudeSpectrum(samples: Float32Array): Float64Array {
  let size = 1
  while (size * 2 <= samples.length) size *= 2
  const real = new Float64Array(size)
  const imag = new Float64Array(size)
  for (let index = 0; index < size; index += 1) {
    real[index] = samples[index] * (0.5 - 0.5 * Math.cos((2 * Math.PI * index) / (size - 1)))
  }
  fft(real, imag)
  const magnitude = new Float64Array(size / 2)
  for (let bin = 0; bin < size / 2; bin += 1) magnitude[bin] = Math.hypot(real[bin], imag[bin])
  return magnitude
}

/** The peaks of a spectrum (`magnitudeSpectrum`), each at its interpolated frequency. */
export function spectralPeaks(magnitude: Float64Array, sampleRate: number): Peak[] {
  const size = magnitude.length * 2
  const first = Math.max(2, Math.floor((PEAK_LOW * size) / sampleRate))
  const last = Math.min(magnitude.length - 2, Math.ceil((PEAK_HIGH * size) / sampleRate))
  let strongest = 0
  for (let bin = first; bin <= last; bin += 1) strongest = Math.max(strongest, magnitude[bin])
  const peaks: Peak[] = []
  if (strongest <= 0) return peaks
  for (let bin = first; bin <= last; bin += 1) {
    const here = magnitude[bin]
    if (here < strongest * PEAK_FLOOR || here <= magnitude[bin - 1] || here < magnitude[bin + 1]) continue
    // parabolic interpolation on the log magnitudes: the peak's frequency between bins
    const [before, at, after] = [magnitude[bin - 1], here, magnitude[bin + 1]].map((value) =>
      Math.log(value + 1e-9),
    )
    const curvature = before - 2 * at + after
    const shift = curvature < 0 ? (0.5 * (before - after)) / curvature : 0
    peaks.push({ frequency: ((bin + shift) * sampleRate) / size, magnitude: here })
  }
  return peaks
}

/** Which harmonic of `pitch` a frequency is (0: none). */
function harmonicNumber(frequency: number, pitch: number): number {
  const ratio = frequency / midiToFrequency(pitch)
  const harmonic = Math.round(ratio)
  if (harmonic < 1 || harmonic > HARMONICS) return 0
  // in semitones for the low harmonics, in fractions of the fundamental for the high ones,
  // where a low note's harmonics lie closer than a semitone and would fit any candidate
  const close =
    Math.abs(12 * Math.log2(ratio / harmonic)) <= HARMONIC_TOLERANCE && Math.abs(ratio - harmonic) <= 0.1
  return close ? harmonic : 0
}

export interface FoundNote {
  /** MIDI pitch */
  pitch: number
  strength: number
}

/**
 * The notes in a set of spectral peaks, strongest first (iterative harmonic summation): each
 * candidate pitch sums the peaks at its harmonics (weighted a little down the series); it
 * must have a peak at its fundamental (else a note an octave or a twelfth below, whose
 * harmonics include every note of a chord, explains them all). The strongest is taken, its
 * harmonics removed, and the next one looked for.
 */
export function notesInPeaks(found: readonly Peak[]): FoundNote[] {
  const peaks = [...found]
  const notes: FoundNote[] = []
  while (notes.length < MAX_NOTES) {
    let best = { pitch: -1, strength: 0 }
    for (let pitch = LOWEST_NOTE; pitch <= HIGHEST_NOTE; pitch += 1) {
      let strength = 0
      let grounded = false
      for (const peak of peaks) {
        const harmonic = harmonicNumber(peak.frequency, pitch)
        if (harmonic === 0) continue
        strength += peak.magnitude * 0.85 ** (harmonic - 1)
        if (harmonic === 1) grounded = true
      }
      if (grounded && strength > best.strength) best = { pitch, strength }
    }
    if (best.pitch < 0 || (notes.length > 0 && best.strength < notes[0].strength * NOTE_FLOOR)) break
    notes.push(best)
    for (let index = peaks.length - 1; index >= 0; index -= 1) {
      if (harmonicNumber(peaks[index].frequency, best.pitch) !== 0) peaks.splice(index, 1)
    }
  }
  return notes
}

/** The notes sounding in a frame (see `notesInPeaks`). */
export function heardNotes(samples: Float32Array, sampleRate: number): FoundNote[] {
  return notesInPeaks(spectralPeaks(magnitudeSpectrum(samples), sampleRate))
}

/**
 * Energy per pitch class (C = 0) of some notes, as a unit vector. Built from notes, not from
 * the spectrum's bins: summing bins smears a low note over three semitones (a 4096-sample
 * frame has 10.8 Hz bins, a semitone at A2 is 6.5 Hz) and turns one bright note into a chord
 * of its harmonics.
 */
export function chromaOf(notes: readonly FoundNote[]): number[] {
  const bins = new Array<number>(12).fill(0)
  // square roots: the root, usually loudest, shouldn't drown the third
  for (const { pitch, strength } of notes) bins[pitch % 12] += Math.sqrt(strength)
  const length = Math.hypot(...bins)
  return length > 0 ? bins.map((value) => value / length) : bins
}

export function chroma(samples: Float32Array, sampleRate: number): number[] {
  return chromaOf(heardNotes(samples, sampleRate))
}

export interface HeardNote {
  /** MIDI pitch of the fundamental (YIN, fractional), or null without a clear one (chords, noise) */
  pitch: number | null
  /** the notes that started, strongest first */
  notes: number[]
  chroma: number[]
}

/**
 * What started at an onset: `after` is a frame shortly after it, `before` (optional) the
 * frame up to it. Only what got louder counts, so notes still ringing on other strings don't
 * pose as the new one; when nothing got louder (a note played again as it was ringing) the
 * frame after is taken whole.
 */
export function analyseNote(
  after: Float32Array,
  sampleRate: number,
  before?: Float32Array,
  minFrequency = 60,
): HeardNote {
  const spectrum = magnitudeSpectrum(after)
  let notes: FoundNote[] = []
  if (before != null && before.length >= after.length) {
    const previous = magnitudeSpectrum(before.subarray(before.length - after.length))
    const added = spectrum.map((value, bin) => Math.max(0, value - previous[bin]))
    notes = notesInPeaks(spectralPeaks(added, sampleRate))
  }
  if (notes.length === 0) notes = notesInPeaks(spectralPeaks(spectrum, sampleRate))
  const frequency = detectPitch(after, sampleRate, minFrequency)
  return {
    pitch: frequency == null ? null : frequencyToMidi(frequency),
    notes: notes.map((note) => note.pitch),
    chroma: chromaOf(notes),
  }
}

/** Median, for the latency test. */
export function median(values: readonly number[]): number | null {
  if (values.length === 0) return null
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
}

/**
 * The latency test: clicks were played at `clicks` (audio time) and the microphone heard
 * onsets at `heard`; the round trip is the median delay from each click to the first onset
 * after it (within `maxDelay` seconds). Null when fewer than `minimum` clicks were heard.
 */
export function measureLatency(
  clicks: readonly number[],
  heard: readonly number[],
  maxDelay = 0.45,
  minimum = 5,
): number | null {
  const delays: number[] = []
  for (const click of clicks) {
    const first = heard
      .filter((time) => time >= click - 0.01 && time <= click + maxDelay)
      .sort((a, b) => a - b)[0]
    if (first != null) delays.push(Math.max(0, first - click))
  }
  return delays.length >= minimum ? median(delays) : null
}

/**
 * A heard note as scoring takes it: the strongest note that started and YIN's pitch (they
 * can differ: a short frame between fast notes is too coarse for the spectrum, YIN needs only
 * a few periods), and the chroma of all of them, for chords.
 */
export function playedOnset(time: number, heard: HeardNote): PlayedOnset {
  const pitches = new Set<number>()
  if (heard.notes.length > 0) pitches.add(heard.notes[0])
  if (heard.pitch != null) pitches.add(Math.round(heard.pitch))
  return { time, pitches: [...pitches], chroma: heard.chroma }
}

/** An onset is analysed this long after it starts (past the pick's noise)… */
export const ANALYSIS_DELAY = 0.03
/** …over this many samples at most (5.4 Hz bins at 44.1 kHz: E2 and F2 are 4.9 Hz apart). */
export const ANALYSIS_FRAME = 8192
const SHORTEST_FRAME = 2048

/**
 * The samples to analyse an onset at frame `onset` with: from `ANALYSIS_DELAY` after it, as
 * long as possible up to the next onset (a power of two, at least 2048 even if the next note
 * cuts in). The frame before the onset, of the same length, is what was ringing already.
 */
export function analysisWindow(
  onset: number,
  nextOnset: number | null,
  sampleRate: number,
): { start: number; length: number } {
  const start = onset + Math.round(ANALYSIS_DELAY * sampleRate)
  const room = nextOnset == null ? ANALYSIS_FRAME : nextOnset - start
  let length = SHORTEST_FRAME
  while (length * 2 <= Math.min(ANALYSIS_FRAME, room)) length *= 2
  return { start, length }
}

/**
 * The microphone pipeline without the microphone: samples in (absolute frames, any block
 * size), notes out. Keeps the last seconds in a ring buffer, finds onsets, and analyses each
 * one once its frame has arrived (or the next onset has cut it short).
 */
export class NoteListener {
  readonly detector: OnsetDetector
  private readonly ring: Float32Array
  /** absolute frame just after the last sample written */
  private written = 0
  private readonly pending: number[] = []

  constructor(
    private readonly sampleRate: number,
    private readonly onNote: (frame: number, heard: HeardNote) => void,
    /** the lowest note expected (Hz), for pitch detection */
    private readonly minFrequency = 60,
    seconds = 3,
  ) {
    this.detector = new OnsetDetector(sampleRate)
    this.ring = new Float32Array(Math.ceil(seconds * sampleRate))
  }

  push(samples: Float32Array, frame: number): void {
    if (frame !== this.written) this.written = frame // a gap: the ring holds stale samples, read() zeroes them
    for (let index = 0; index < samples.length; index += 1)
      this.ring[(frame + index) % this.ring.length] = samples[index]
    const onsets = this.detector.push(samples, frame)
    this.written = frame + samples.length
    this.pending.push(...onsets)
    this.analyseDue()
  }

  private analyseDue(): void {
    while (this.pending.length > 0) {
      const onset = this.pending[0]
      const { start, length } = analysisWindow(onset, this.pending[1] ?? null, this.sampleRate)
      if (start + length > this.written) return
      this.pending.shift()
      const before = this.read(onset - length, length)
      this.onNote(onset, analyseNote(this.read(start, length), this.sampleRate, before, this.minFrequency))
    }
  }

  /** `length` samples from absolute frame `from`; what the ring no longer (or never) held is 0. */
  private read(from: number, length: number): Float32Array {
    const out = new Float32Array(length)
    const oldest = this.written - this.ring.length
    for (let index = 0; index < length; index += 1) {
      const at = from + index
      if (at >= Math.max(0, oldest) && at < this.written) out[index] = this.ring[at % this.ring.length]
    }
    return out
  }
}
