/**
 * The recording's player on the audio thread (Big win 27). It holds the decoded recording and
 * plays it as the page tells it: "from frame f, play from sample p at speed r" (commands
 * queued ahead, applied sample-exact inside a block; one that arrives late starts where the
 * recording would be by now). A speed change continues seamlessly; a jump crossfades over
 * 10 ms. Pitch stays: `TimeStretcher` (WSOLA).
 *
 * Built by Vite as a file of its own (`?worker&url` in recordingPlayer.ts), with the stretcher
 * bundled in.
 */
import { TimeStretcher } from '../../utils/timeStretch'

declare const currentFrame: number
declare const sampleRate: number
declare class AudioWorkletProcessor {
  readonly port: MessagePort
}
declare function registerProcessor(name: string, processor: unknown): void

export type PlayerMessage =
  | { type: 'load'; channels: Float32Array[] }
  | { type: 'play'; frame: number; position: number; rate: number }
  /** drop the commands from this frame on */
  | { type: 'clear'; frame: number }
  /** fade out now and forget the queue */
  | { type: 'stop' }

interface Command {
  frame: number
  position: number
  rate: number
}

/** A recording position this close (samples, as a share of the sample rate) is no jump. */
const SAME_PLACE_SECONDS = 0.02
const FADE_SECONDS = 0.01

interface Voice {
  stretcher: TimeStretcher
  /** gain now and its change per sample */
  gain: number
  step: number
}

class RecordingProcessor extends AudioWorkletProcessor {
  private channels: Float32Array[] = []

  private queue: Command[] = []

  private voices: Voice[] = []

  private scratch = [new Float32Array(128), new Float32Array(128)]

  private readonly fadeStep = 1 / Math.max(1, Math.round(sampleRate * FADE_SECONDS))

  constructor() {
    super()
    this.port.onmessage = (event: MessageEvent<PlayerMessage>) => this.receive(event.data)
  }

  private receive(message: PlayerMessage): void {
    if (message.type === 'load') {
      this.channels = message.channels
      this.voices = []
    } else if (message.type === 'play') {
      this.queue.push({ frame: message.frame, position: message.position, rate: message.rate })
      this.queue.sort((a, b) => a.frame - b.frame)
    } else if (message.type === 'clear') {
      this.queue = this.queue.filter((command) => command.frame < message.frame)
    } else {
      this.queue = []
      this.fadeAllOut()
    }
  }

  private fadeAllOut(): void {
    for (const voice of this.voices) voice.step = -this.fadeStep
  }

  /** A command takes effect at frame `at` (it may have been meant for an earlier one). */
  private apply(command: Command, at: number): void {
    const position = command.position + (at - command.frame) * command.rate
    const current = this.voices.find((voice) => voice.step >= 0)
    if (
      current != null &&
      Math.abs(current.stretcher.position() - position) < sampleRate * SAME_PLACE_SECONDS
    ) {
      current.stretcher.rate = command.rate
      return
    }
    this.fadeAllOut()
    const stretcher = new TimeStretcher(this.channels, sampleRate, position, command.rate)
    this.voices.push({ stretcher, gain: 0, step: this.fadeStep })
  }

  process(_inputs: Float32Array[][], outputs: Float32Array[][]): boolean {
    const output = outputs[0]
    const frames = output[0]?.length ?? 128
    if (this.scratch[0].length < frames) this.scratch = [new Float32Array(frames), new Float32Array(frames)]
    for (const channel of output) channel.fill(0)
    if (this.channels.length === 0) return true
    let done = 0
    while (done < frames) {
      const frame = currentFrame + done
      // the commands due by now
      while (this.queue.length > 0 && this.queue[0].frame <= frame) this.apply(this.queue.shift()!, frame)
      const nextCommand = this.queue[0]?.frame ?? Infinity
      const count = Math.min(frames - done, Math.max(1, nextCommand - frame))
      this.mix(output, done, count)
      done += count
    }
    this.voices = this.voices.filter((voice) => voice.gain > 0 || voice.step > 0)
    return true
  }

  private mix(output: Float32Array[], offset: number, count: number): void {
    for (const voice of this.voices) {
      voice.stretcher.render(this.scratch, 0, count)
      for (let i = 0; i < count; i += 1) {
        voice.gain = Math.min(1, Math.max(0, voice.gain + voice.step))
        for (let channel = 0; channel < output.length; channel += 1) {
          output[channel][offset + i] += this.scratch[Math.min(channel, 1)][i] * voice.gain
        }
      }
      if (voice.gain >= 1) voice.step = 0
    }
  }
}

registerProcessor('guitartab-recording', RecordingProcessor)
