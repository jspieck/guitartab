import { NoteListener, type HeardNote } from '../../utils/noteDetection'
// a file of its own in the build (a plain asset this small would be inlined as a data: URL,
// which the Content-Security-Policy's script-src doesn't allow for worklets)
import captureWorkletUrl from './captureWorklet.js?worker&url'

/**
 * The microphone (or an audio interface) for listening: raw input (no echo cancellation,
 * noise suppression or gain control, which bend a tone's level and timing) into the capture
 * worklet, whose blocks go through `NoteListener`. Only open while listening is on; the input
 * isn't connected to the speakers.
 */
export interface MicInput {
  readonly sampleRate: number
  /** input level, 0…1 (from the onset detector's last step) */
  level(): number
  close(): void
}

export class MicrophoneError extends Error {}

export async function openMicrophone(
  context: AudioContext,
  onNote: (frame: number, heard: HeardNote) => void,
  minFrequency: number,
): Promise<MicInput> {
  if (typeof navigator === 'undefined' || navigator.mediaDevices?.getUserMedia == null) {
    throw new MicrophoneError('This browser gives no microphone access.')
  }
  if (context.audioWorklet == null) throw new MicrophoneError('This browser can’t process microphone input.')
  let stream: MediaStream
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    })
  } catch (error) {
    throw new MicrophoneError(
      error instanceof DOMException && error.name === 'NotAllowedError'
        ? 'Microphone access was denied. Allow it in the browser to play along.'
        : 'No microphone found.',
    )
  }
  try {
    await context.resume().catch(() => undefined)
    await context.audioWorklet.addModule(captureWorkletUrl)
  } catch {
    stream.getTracks().forEach((track) => track.stop())
    throw new MicrophoneError('The microphone input couldn’t be started.')
  }
  const listener = new NoteListener(context.sampleRate, onNote, minFrequency)
  const source = context.createMediaStreamSource(stream)
  const capture = new AudioWorkletNode(context, 'guitartab-capture', {
    numberOfInputs: 1,
    numberOfOutputs: 1,
    outputChannelCount: [1],
    channelCount: 1,
    channelCountMode: 'explicit',
  })
  // a node that reaches no destination isn't processed in every browser: a silent path
  const silence = context.createGain()
  silence.gain.value = 0
  source.connect(capture).connect(silence).connect(context.destination)
  capture.port.onmessage = (event: MessageEvent<{ frame: number; samples: Float32Array }>) => {
    listener.push(event.data.samples, event.data.frame)
  }
  return {
    sampleRate: context.sampleRate,
    level: () => Math.min(1, Math.max(0, (listener.detector.levelDb + 70) / 50)),
    close() {
      capture.port.onmessage = null
      source.disconnect()
      capture.disconnect()
      silence.disconnect()
      stream.getTracks().forEach((track) => track.stop())
    },
  }
}
