/* global AudioWorkletProcessor, registerProcessor, currentFrame */
/**
 * Microphone capture for listening (Big win 37), on the audio thread: copies the input into
 * blocks of 1024 samples and posts each with the AudioContext frame its first sample was
 * captured at, so onsets line up with what playback scheduled. The analysis runs on the page
 * (utils/noteDetection.ts), not here, to keep the audio thread light.
 *
 * Plain JavaScript without imports: Vite builds it as a file of its own (`?worker&url` in
 * micInput.ts), and a worklet module can't use the app's chunks.
 */
const BLOCK = 1024

class CaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super()
    this.buffer = new Float32Array(BLOCK)
    this.filled = 0
    this.start = 0
  }

  process(inputs) {
    const channel = inputs[0] && inputs[0][0]
    if (channel == null) return true
    // a gap (the input paused): start a new block so its frame stays right
    if (this.filled > 0 && currentFrame !== this.start + this.filled) this.filled = 0
    if (this.filled === 0) this.start = currentFrame
    this.buffer.set(channel.subarray(0, Math.min(channel.length, BLOCK - this.filled)), this.filled)
    this.filled += channel.length
    if (this.filled >= BLOCK) {
      this.port.postMessage({ frame: this.start, samples: this.buffer }, [this.buffer.buffer])
      this.buffer = new Float32Array(BLOCK)
      this.filled = 0
    }
    return true
  }
}

registerProcessor('guitartab-capture', CaptureProcessor)
