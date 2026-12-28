import { audioGraph } from '../audio/audioGraph'
import { metronome } from '../audio/metronome'

/** Clicks are scheduled this far ahead (seconds), looked at every `LOOK_EVERY` ms. */
const LOOK_AHEAD = 0.3
const LOOK_EVERY = 60

/** Plays the recording for tapping along, or with clicks on given beats. */
export class RecordingPreview {
  private source: AudioBufferSourceNode | null = null
  private timer: ReturnType<typeof setInterval> | null = null
  private clicks: OscillatorNode[] = []
  /** context time at which the recording's start would have played */
  private origin = 0

  /** `clicks`: beats in the recording (seconds), in order; `onEnd` only when it plays to its end. */
  async play(
    buffer: AudioBuffer,
    from: number,
    clicks: readonly { time: number; accent: boolean }[],
    onEnd: () => void,
  ): Promise<void> {
    this.stop()
    await audioGraph.ensureContextRunning()
    const { context } = audioGraph
    const source = context.createBufferSource()
    source.buffer = buffer
    source.connect(audioGraph.masterGain)
    const begin = context.currentTime + 0.1
    this.origin = begin - from
    source.onended = () => {
      if (this.source !== source) return
      this.stop()
      onEnd()
    }
    source.start(begin, from)
    this.source = source
    let next = clicks.findIndex((click) => click.time >= from)
    if (next === -1) return
    const schedule = () => {
      while (next < clicks.length && this.origin + clicks[next].time < context.currentTime + LOOK_AHEAD) {
        this.clicks.push(metronome.playClick(this.origin + clicks[next].time, clicks[next].accent))
        next += 1
      }
      this.clicks = this.clicks.slice(-8)
    }
    schedule()
    this.timer = setInterval(schedule, LOOK_EVERY)
  }

  stop(): void {
    if (this.timer != null) clearInterval(this.timer)
    this.timer = null
    const { source } = this
    this.source = null
    source?.stop()
    source?.disconnect()
    for (const click of this.clicks) click.disconnect()
    this.clicks = []
  }

  /** The place in the recording heard from the speakers now, or at an event's time stamp. */
  heardAt(timeStamp = performance.now()): number {
    const { context } = audioGraph
    const output = context.getOutputTimestamp?.()
    const time =
      output?.contextTime != null && output.performanceTime
        ? output.contextTime + (timeStamp - output.performanceTime) / 1000
        : context.currentTime - (context.outputLatency || context.baseLatency || 0)
    return time - this.origin
  }
}
