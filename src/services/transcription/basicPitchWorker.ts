import * as tf from '@tensorflow/tfjs-core'
import { loadGraphModel, type GraphModel } from '@tensorflow/tfjs-converter'
import { setWasmPaths } from '@tensorflow/tfjs-backend-wasm'
import wasmUrl from '@tensorflow/tfjs-backend-wasm/dist/tfjs-backend-wasm.wasm?url'
import wasmSimdUrl from '@tensorflow/tfjs-backend-wasm/dist/tfjs-backend-wasm-simd.wasm?url'
import wasmThreadedUrl from '@tensorflow/tfjs-backend-wasm/dist/tfjs-backend-wasm-threaded-simd.wasm?url'
import modelUrl from './model/basic-pitch.json?url'
import weightsUrl from './model/basic-pitch.bin?url'
import {
  extractNotes,
  FRAME_HOP,
  KEPT_FRAMES,
  KEYS,
  TRIM_FRAMES,
  WINDOW_HOP,
  WINDOW_SAMPLES,
  type Activations,
  type ExtractionOptions,
  type HeardNote,
} from './noteExtraction'

/**
 * Runs Basic Pitch over a recording, off the main thread, and keeps the result, so another
 * tuning or sensitivity gives its notes at once. Cancelling is terminating the worker.
 */
export type ListenRequest =
  { type: 'listen'; audio: Float32Array } | { type: 'notes'; id: number; options: ExtractionOptions }

export type ListenReply =
  | { type: 'progress'; fraction: number }
  | { type: 'heard' }
  | { type: 'notes'; id: number; notes: HeardNote[] }
  | { type: 'error'; message: string }

// The model's outputs by name: how likely each key sounds, and starts.
const FRAMES_OUTPUT = 'Identity_1'
const ONSETS_OUTPUT = 'Identity_2'

let heard: Activations | null = null

function reply(message: ListenReply): void {
  self.postMessage(message)
}

async function fetched(url: string): Promise<Response> {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`Could not load the note recognition (${response.status}).`)
  return response
}

async function loadModel(): Promise<GraphModel> {
  setWasmPaths({
    'tfjs-backend-wasm.wasm': wasmUrl,
    'tfjs-backend-wasm-simd.wasm': wasmSimdUrl,
    'tfjs-backend-wasm-threaded-simd.wasm': wasmThreadedUrl,
  })
  if (!(await tf.setBackend('wasm'))) throw new Error('This browser can’t run the note recognition.')
  const [topology, weights] = await Promise.all([
    fetched(modelUrl).then((response) => response.json()),
    fetched(weightsUrl).then((response) => response.arrayBuffer()),
  ])
  // The files have names of their own here, so the weights are handed over instead of looked up.
  return loadGraphModel({
    load: () =>
      Promise.resolve({
        modelTopology: topology.modelTopology,
        format: topology.format,
        signature: topology.signature,
        weightSpecs: topology.weightsManifest.flatMap(
          (group: { weights: tf.io.WeightsManifestEntry[] }) => group.weights,
        ),
        weightData: weights,
      }),
  })
}

async function listen(audio: Float32Array): Promise<Activations> {
  const model = await loadModel()
  // The first window starts with silence in place of the frames that are cut off.
  const lead = TRIM_FRAMES * FRAME_HOP
  const windows = Math.ceil((audio.length + lead) / WINDOW_HOP)
  const frames = new Float32Array(windows * KEPT_FRAMES * KEYS)
  const onsets = new Float32Array(frames.length)
  for (let i = 0; i < windows; i += 1) {
    const samples = new Float32Array(WINDOW_SAMPLES)
    const from = i * WINDOW_HOP - lead
    samples.set(audio.subarray(Math.max(0, from), from + WINDOW_SAMPLES), Math.max(0, -from))
    const input = tf.tensor3d(samples, [1, WINDOW_SAMPLES, 1])
    const outputs = model.execute(input, [FRAMES_OUTPUT, ONSETS_OUTPUT]) as tf.Tensor[]
    const kept = outputs.map((output) =>
      output.dataSync<'float32'>().subarray(TRIM_FRAMES * KEYS, (TRIM_FRAMES + KEPT_FRAMES) * KEYS),
    )
    frames.set(kept[0], i * KEPT_FRAMES * KEYS)
    onsets.set(kept[1], i * KEPT_FRAMES * KEYS)
    tf.dispose([input, ...outputs])
    reply({ type: 'progress', fraction: (i + 1) / windows })
  }
  model.dispose()
  return { frames, onsets }
}

self.onmessage = async ({ data }: MessageEvent<ListenRequest>) => {
  try {
    if (data.type === 'listen') {
      heard = await listen(data.audio)
      reply({ type: 'heard' })
    } else if (heard != null) {
      reply({ type: 'notes', id: data.id, notes: extractNotes(heard, data.options) })
    }
  } catch (error) {
    reply({ type: 'error', message: error instanceof Error ? error.message : String(error) })
  }
}
