/**
 * Plays audio slower or faster without changing its pitch (Big win 27): WSOLA, overlapping
 * windowed grains of the input put down at a fixed output hop, each grain taken from where
 * it best continues the one before (a short search around its nominal place). Pure and
 * streaming: the recording's AudioWorklet renders it block by block, so a speed change or
 * a jump takes effect at once and nothing is computed ahead.
 *
 * At speed 1 the grains sit exactly one hop apart and the Hann windows add up to 1: the
 * output is the input, sample for sample.
 */

/** Output hop and half the grain (seconds). 50 ms grains suit guitars and voices. */
const HOP_SECONDS = 0.025
/** How far a grain may move from its nominal place to fit (seconds). */
const SEARCH_SECONDS = 0.012
/** Correlation on every 4th sample, first in steps of 2, then refined. */
const STRIDE = 4

export class TimeStretcher {
  readonly hop: number

  private readonly size: number

  private readonly search: number

  private readonly window: Float32Array

  /** the pending second half of the last grain, per output channel */
  private readonly tail: Float32Array[]

  /** the block ready to be read out, per output channel */
  private readonly block: Float32Array[]

  private read: number

  /** nominal input start of the next grain (samples; can be fractional) */
  private nominal: number

  /** input start of the last grain */
  private previous: number

  /** where the block being read out starts in the input (nominal) */
  private blockStart: number

  rate: number

  constructor(
    private readonly source: readonly Float32Array[],
    sampleRate: number,
    position: number,
    rate: number,
    channels = 2,
  ) {
    this.hop = Math.max(32, Math.round(sampleRate * HOP_SECONDS))
    this.size = this.hop * 2
    this.search = Math.round(sampleRate * SEARCH_SECONDS)
    this.window = new Float32Array(this.size)
    // periodic Hann: copies one hop apart add up to exactly 1
    for (let i = 0; i < this.size; i += 1)
      this.window[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / this.size)
    this.tail = Array.from({ length: channels }, () => new Float32Array(this.hop))
    this.block = Array.from({ length: channels }, () => new Float32Array(this.hop))
    this.rate = rate
    // A grain before the first, starting one hop early: its second half makes the first block,
    // so output sample 0 is input `position` at full weight.
    const start = Math.round(position) - this.hop
    this.previous = start
    this.nominal = start + this.hop * rate
    this.blockStart = Math.round(position)
    this.putGrain(start, false)
    this.read = this.hop
  }

  /** The input position (samples) the next output sample plays. */
  position(): number {
    return this.blockStart + this.read * this.rate
  }

  /** Writes `count` samples into each output channel from `offset`. */
  render(outputs: readonly Float32Array[], offset: number, count: number): void {
    let written = 0
    while (written < count) {
      if (this.read >= this.hop) this.nextBlock()
      const n = Math.min(count - written, this.hop - this.read)
      for (let channel = 0; channel < outputs.length; channel += 1) {
        const from = this.block[Math.min(channel, this.block.length - 1)]
        outputs[channel].set(from.subarray(this.read, this.read + n), offset + written)
      }
      this.read += n
      written += n
    }
  }

  private nextBlock(): void {
    const exact = Math.abs(this.rate - 1) < 1e-6
    const nominal = Math.round(this.nominal)
    const start = exact ? this.previous + this.hop : this.bestStart(nominal)
    this.blockStart = this.previous + this.hop
    this.putGrain(start, true)
    this.previous = start
    // (at speed 1 the nominal place follows the grains, so a resumed exact run stays exact)
    this.nominal = exact ? start + this.hop : this.nominal + this.hop * this.rate
    this.read = 0
  }

  /**
   * Adds a grain starting at input `start`: its first half on the pending tail makes the next
   * block (when `emit`), its second half becomes the new tail.
   */
  private putGrain(start: number, emit: boolean): void {
    const { hop, window, source } = this
    for (let channel = 0; channel < this.tail.length; channel += 1) {
      const input = source[Math.min(channel, source.length - 1)]
      const tail = this.tail[channel]
      const block = this.block[channel]
      for (let i = 0; i < hop; i += 1) {
        const at = start + i
        const sample = at >= 0 && at < input.length ? input[at] : 0
        block[i] = emit ? tail[i] + sample * window[i] : 0
      }
      for (let i = 0; i < hop; i += 1) {
        const at = start + hop + i
        tail[i] = (at >= 0 && at < input.length ? input[at] : 0) * window[hop + i]
      }
    }
  }

  /** Mono input sample (channels summed), 0 outside the recording. */
  private mono(at: number): number {
    let sum = 0
    for (const channel of this.source) sum += at >= 0 && at < channel.length ? channel[at] : 0
    return sum
  }

  /**
   * The grain start near `nominal` whose first half best matches what naturally follows the
   * last grain (normalized cross-correlation on the mono mix).
   */
  private bestStart(nominal: number): number {
    const target = this.previous + this.hop
    const score = (start: number, stride: number) => {
      let dot = 0
      let energy = 1e-9
      for (let i = 0; i < this.hop; i += stride) {
        const candidate = this.mono(start + i)
        dot += candidate * this.mono(target + i)
        energy += candidate * candidate
      }
      return dot / Math.sqrt(energy)
    }
    let best = nominal
    let bestScore = -Infinity
    for (let delta = -this.search; delta <= this.search; delta += 2) {
      const value = score(nominal + delta, STRIDE)
      if (value > bestScore) {
        bestScore = value
        best = nominal + delta
      }
    }
    const coarse = best
    bestScore = -Infinity
    for (let delta = -2; delta <= 2; delta += 1) {
      const value = score(coarse + delta, 2)
      if (value > bestScore) {
        bestScore = value
        best = coarse + delta
      }
    }
    return best
  }
}
