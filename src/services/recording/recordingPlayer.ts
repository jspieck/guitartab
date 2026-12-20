import type { PlayerMessage } from './playerWorklet'
import type { TimelineAction } from './recordingTimeline'
// a file of its own in the build with the stretcher bundled in (the CSP's script-src doesn't
// allow a data: URL for a worklet, see micInput.ts)
import playerWorkletUrl from './playerWorklet.ts?worker&url'

/**
 * The recording's sound on the page side (Big win 27): the player worklet, a volume, into the
 * master chain (so the master volume, EQ and limiter apply as to the song's tracks). Turns
 * the timeline's actions (audio clock seconds, recording seconds) into the worklet's frames
 * and samples.
 */
export class RecordingPlayer {
  private constructor(
    private readonly context: BaseAudioContext,
    private readonly node: AudioWorkletNode,
    private readonly gain: GainNode,
  ) {}

  static async create(context: BaseAudioContext, destination: AudioNode): Promise<RecordingPlayer> {
    if (context.audioWorklet == null)
      throw new Error('This browser can’t play a recording along with the song.')
    await context.audioWorklet.addModule(playerWorkletUrl)
    const node = new AudioWorkletNode(context, 'guitartab-recording', {
      numberOfInputs: 0,
      numberOfOutputs: 1,
      outputChannelCount: [2],
    })
    const gain = context.createGain()
    node.connect(gain).connect(destination)
    return new RecordingPlayer(context, node, gain)
  }

  private post(message: PlayerMessage, transfer: Transferable[] = []): void {
    this.node.port.postMessage(message, transfer)
  }

  /** Hands the decoded recording to the worklet (the arrays are moved, not copied). */
  load(channels: Float32Array[]): void {
    this.post(
      { type: 'load', channels },
      channels.map((channel) => channel.buffer),
    )
  }

  send(actions: readonly TimelineAction[]): void {
    const rate = this.context.sampleRate
    for (const action of actions) {
      const frame = Math.round(action.time * rate)
      if (action.kind === 'clear') this.post({ type: 'clear', frame })
      else this.post({ type: 'play', frame, position: action.position * rate, rate: action.rate })
    }
  }

  stop(): void {
    this.post({ type: 'stop' })
  }

  setVolume(volume: number): void {
    this.gain.gain.setTargetAtTime(volume, this.context.currentTime, 0.02)
  }

  dispose(): void {
    this.stop()
    this.node.disconnect()
    this.gain.disconnect()
  }
}
