import { describe, expect, it } from 'vitest'
import { analyseNote, chroma, fft, measureLatency, median, OnsetDetector } from '../src/utils/noteDetection'
import { chordTemplate, chromaSimilarity, pitchesMatch } from '../src/utils/performanceScore'
import { feed, renderClip, SAMPLE_RATE } from './helpers/pluckedClips'

const E2 = 40
const A2 = 45
const G3 = 55

function onsetsOf(clip: Float32Array, startFrame = 0): number[] {
  const detector = new OnsetDetector(SAMPLE_RATE)
  return feed(clip, (block, frame) => detector.push(block, frame), startFrame).map(
    (frame) => frame / SAMPLE_RATE,
  )
}

/** The frame from `time` + 30 ms, as micInput analyses it. */
function frameAt(clip: Float32Array, time: number, length = 4096): Float32Array {
  const start = Math.round((time + 0.03) * SAMPLE_RATE)
  return clip.slice(start, start + length)
}

describe('fft', () => {
  it('finds a sine in its bin', () => {
    const size = 1024
    const real = new Float64Array(size)
    const imag = new Float64Array(size)
    for (let index = 0; index < size; index += 1) real[index] = Math.sin((2 * Math.PI * 32 * index) / size)
    fft(real, imag)
    const magnitudes = Array.from(real, (value, index) => Math.hypot(value, imag[index]))
    expect(magnitudes.indexOf(Math.max(...magnitudes.slice(0, size / 2)))).toBe(32)
    expect(magnitudes[32]).toBeCloseTo(size / 2, 3)
  })
})

describe('OnsetDetector', () => {
  it('finds each pluck of a riff within 10 ms', () => {
    const times = [0.2, 0.6, 0.85, 1.1, 1.5, 1.75]
    const pitches = [E2, E2 + 2, E2 + 3, A2, A2 + 2, G3]
    const clip = renderClip(
      times.map((time, index) => ({ time, pitches: [pitches[index]] })),
      2.2,
    )
    const onsets = onsetsOf(clip)
    expect(onsets).toHaveLength(times.length)
    onsets.forEach((onset, index) => expect(Math.abs(onset - times[index])).toBeLessThan(0.01))
  })

  it('reports absolute frames, also across uneven blocks', () => {
    const clip = renderClip([{ time: 0.3, pitches: [A2] }], 0.8)
    const detector = new OnsetDetector(SAMPLE_RATE)
    const start = 123_456
    const found = feed(clip, (block, frame) => detector.push(block, frame), start, 700)
    expect(found).toHaveLength(1)
    expect(Math.abs((found[0] - start) / SAMPLE_RATE - 0.3)).toBeLessThan(0.01)
  })

  it('takes a strum as one onset and ignores steady noise', () => {
    const clip = renderClip([{ time: 0.4, pitches: [E2, 47, 52, 56, 59, 64], strum: 0.008 }], 1.5, {
      noise: 0.01,
    })
    const onsets = onsetsOf(clip)
    expect(onsets).toHaveLength(1)
    expect(Math.abs(onsets[0] - 0.4)).toBeLessThan(0.015)
  })

  it('hears nothing in silence or noise alone', () => {
    expect(onsetsOf(new Float32Array(SAMPLE_RATE))).toEqual([])
    expect(onsetsOf(renderClip([], 1, { noise: 0.02 }))).toEqual([])
  })

  it('hears a note played while the last one still rings', () => {
    const clip = renderClip(
      [
        { time: 0.2, pitches: [A2], level: 0.4 },
        { time: 0.45, pitches: [A2 + 7], level: 0.2 },
      ],
      1,
    )
    expect(onsetsOf(clip)).toHaveLength(2)
  })
})

describe('analyseNote', () => {
  it.each([E2, A2, 50, G3, 59, 64, 76])('names a single plucked note (MIDI %i)', (pitch) => {
    const clip = renderClip([{ time: 0, pitches: [pitch] }], 0.4)
    const heard = analyseNote(frameAt(clip, 0), SAMPLE_RATE)
    expect(heard.pitch).not.toBeNull()
    expect(Math.round(heard.pitch!)).toBe(pitch)
    expect(pitchesMatch([pitch], { time: 0, pitches: [heard.pitch!], chroma: heard.chroma })).toBe(true)
    expect(pitchesMatch([pitch + 1], { time: 0, pitches: [heard.pitch!], chroma: heard.chroma })).toBe(false)
  })

  it('tells chords apart by their chroma', () => {
    const E_MAJOR = [40, 47, 52, 56, 59, 64]
    const A_MINOR = [45, 52, 57, 60, 64]
    const G_MAJOR = [43, 47, 50, 55, 59, 67]
    const C_MAJOR = [48, 52, 55, 60, 64]
    const chords = [E_MAJOR, A_MINOR, G_MAJOR, C_MAJOR]
    for (const played of chords) {
      const clip = renderClip([{ time: 0, pitches: played, strum: 0.01 }], 0.5, { seed: played[0] })
      const heard = analyseNote(frameAt(clip, 0.05), SAMPLE_RATE)
      const onset = { time: 0, pitches: heard.pitch == null ? [] : [heard.pitch], chroma: heard.chroma }
      for (const expected of chords) {
        expect(pitchesMatch(expected, onset), `${played} heard as ${expected}`).toBe(expected === played)
      }
    }
  })

  it('has a unit chroma vector', () => {
    const vector = chroma(renderClip([{ time: 0, pitches: [A2] }], 0.2), SAMPLE_RATE)
    expect(Math.hypot(...vector)).toBeCloseTo(1, 6)
    expect(vector.indexOf(Math.max(...vector))).toBe(9) // A
    expect(chromaSimilarity(vector, chordTemplate([A2]))).toBeGreaterThan(0.8)
  })
})

describe('measureLatency', () => {
  it('is the median delay from click to the first onset after it', () => {
    const clicks = [1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5]
    const heard = clicks.map((click, index) => click + 0.08 + (index % 3) * 0.004)
    expect(measureLatency(clicks, [...heard, 2.2, 3.9])).toBeCloseTo(0.084, 3)
  })

  it('needs most clicks to be heard', () => {
    expect(measureLatency([1, 2, 3, 4, 5, 6], [1.1, 2.1, 3.1])).toBeNull()
    expect(median([])).toBeNull()
    expect(median([3, 1, 2, 10])).toBe(2.5)
  })

  it('finds the clicks of a recorded latency test', () => {
    // clicks through speakers into the microphone: short bright bursts 90 ms after each click
    const clicks = [0.3, 0.8, 1.3, 1.8, 2.3, 2.8, 3.3, 3.8]
    const clip = new Float32Array(Math.round(4.3 * SAMPLE_RATE))
    for (const click of clicks) {
      const start = Math.round((click + 0.09) * SAMPLE_RATE)
      for (let index = 0; index < 900; index += 1) {
        clip[start + index] +=
          0.3 * Math.sin((2 * Math.PI * 1500 * index) / SAMPLE_RATE) * Math.exp(-index / 200)
      }
    }
    expect(measureLatency(clicks, onsetsOf(clip))).toBeCloseTo(0.09, 2)
  })
})
