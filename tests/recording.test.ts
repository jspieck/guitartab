import { describe, expect, it } from 'vitest'
import {
  barStarts,
  barTempo,
  mapFromTaps,
  moveBarLine,
  positionAt,
  removeAnchor,
  secondsAt,
  shiftMap,
  tapsInBar,
  uniformMap,
  type WrittenBar,
} from '../src/utils/audioTimeMap'
import { TimeStretcher } from '../src/utils/timeStretch'
import { barWavePath, computePeaks, firstSound, peakBetween, PEAKS_PER_SECOND } from '../src/utils/waveform'
import { RecordingTimeline } from '../src/services/recording/recordingTimeline'
import { mixLevels, validLink } from '../src/services/recording/recordingLink'

/** Playing along with a recording (Big win 27): the pure parts. */

const bars = (count: number, bpm = 120, length = 1): WrittenBar[] =>
  Array.from({ length: count }, () => ({ length, bpm }))

describe('audio time map', () => {
  it('plays the song at its written tempo from where bar 1 starts', () => {
    const starts = barStarts(uniformMap(1.5), bars(3))
    // 4/4 at 120 BPM: 2 s a bar
    expect(starts).toEqual([1.5, 3.5, 5.5, 7.5])
    expect(barTempo(starts, bars(3), 1)).toBeCloseTo(120)
  })

  it('spreads the bars between two anchors by their written length', () => {
    const song = [...bars(1), { length: 0.5, bpm: 120 }, ...bars(1)]
    // 2.5 written bars of 2 s take 10 s in the recording: everything at half speed
    const starts = barStarts(
      {
        anchors: [
          [0, 0],
          [3, 10],
        ],
      },
      song,
    )
    expect(starts).toEqual([0, 4, 6, 10])
    expect(barTempo(starts, song, 0)).toBeCloseTo(60)
  })

  it('goes on at the nearest interval’s tempo before the first and after the last anchor', () => {
    const starts = barStarts(
      {
        anchors: [
          [2, 10],
          [4, 14],
        ],
      },
      bars(6),
    )
    expect(starts[0]).toBeCloseTo(6)
    expect(starts[6]).toBeCloseTo(18)
  })

  it('finds the bar playing at a time and back', () => {
    const song = bars(4)
    const starts = barStarts(
      {
        anchors: [
          [0, 1],
          [4, 13],
        ],
      },
      song,
    )
    const at = positionAt(starts, song, 8.5)
    expect(at.index).toBe(2)
    expect(at.whole).toBeCloseTo(0.5)
    expect(secondsAt(starts, song, at.index, at.whole)).toBeCloseTo(8.5)
    expect(positionAt(starts, song, -5)).toEqual({ index: 0, whole: 0 })
  })

  it('moves a dragged bar line between its neighbours and makes it an anchor', () => {
    const song = bars(8)
    let map = uniformMap(0)
    map = moveBarLine(map, song, 4, 10)
    expect(barStarts(map, song)[4]).toBe(10)
    // bars 1–3 spread evenly, the rest continue at the new tempo
    expect(barStarts(map, song)[2]).toBeCloseTo(5)
    expect(barStarts(map, song)[6]).toBeCloseTo(15)
    // can't be dragged past the anchor before it
    map = moveBarLine(map, song, 2, 12)
    expect(barStarts(map, song)[2]).toBeLessThan(10)
    // the only anchor moves the whole map
    const moved = moveBarLine(uniformMap(1), song, 0, 3)
    expect(barStarts(moved, song).slice(0, 2)).toEqual([3, 5])
    expect(removeAnchor(map, 4).anchors.some(([index]) => index === 4)).toBe(false)
    expect(removeAnchor(uniformMap(2), 0).anchors).toEqual([[0, 2]])
    expect(barStarts(shiftMap(uniformMap(1), 0.25), song)[0]).toBe(1.25)
  })

  it('counts taps per bar in the meter’s pulse', () => {
    expect(tapsInBar(4, 4)).toBe(4)
    expect(tapsInBar(3, 4)).toBe(3)
    expect(tapsInBar(6, 8)).toBe(2)
    expect(tapsInBar(12, 8)).toBe(4)
    expect(tapsInBar(7, 8)).toBe(7)
    expect(tapsInBar(2, 2)).toBe(4)
  })

  it('turns jittery taps into bar anchors close to the real downbeats', () => {
    // the recording: bar 1 at 2.0 s, 100 BPM (0.6 s a beat), slowing to 90 BPM from bar 5
    const beatTimes: number[] = []
    let time = 2
    for (let beat = 0; beat < 32; beat += 1) {
      beatTimes.push(time)
      time += beat < 16 ? 0.6 : 2 / 3
    }
    let seed = 7
    const jitter = () => {
      seed = (seed * 16807) % 2147483647
      return (seed / 2147483647 - 0.5) * 0.05
    }
    const taps = beatTimes.map((at) => at + jitter())
    const map = mapFromTaps(taps, Array(8).fill(4))!
    const starts = barStarts(map, bars(8))
    for (let bar = 0; bar < 8; bar += 1) expect(Math.abs(starts[bar] - beatTimes[bar * 4])).toBeLessThan(0.02)
    expect(barTempo(starts, bars(8), 1)).toBeCloseTo(100, -0.5)
    expect(barTempo(starts, bars(8), 6)).toBeCloseTo(90, -0.5)
    expect(mapFromTaps([1], [4])).toBeNull()
  })
})

describe('time stretch (WSOLA)', () => {
  const RATE = 8000

  function sine(seconds: number, frequency: number): Float32Array {
    return Float32Array.from({ length: seconds * RATE }, (_, i) =>
      Math.sin((2 * Math.PI * frequency * i) / RATE),
    )
  }

  function render(stretcher: TimeStretcher, samples: number): Float32Array {
    const out = [new Float32Array(samples), new Float32Array(samples)]
    // in blocks of 128, as the worklet does
    for (let offset = 0; offset < samples; offset += 128)
      stretcher.render(out, offset, Math.min(128, samples - offset))
    return out[0]
  }

  /** Frequency from upward zero crossings. */
  function frequencyOf(signal: Float32Array): number {
    const crossings: number[] = []
    for (let i = 1; i < signal.length; i += 1) if (signal[i - 1] < 0 && signal[i] >= 0) crossings.push(i)
    return ((crossings.length - 1) * RATE) / (crossings[crossings.length - 1] - crossings[0])
  }

  it('gives back the input sample for sample at speed 1', () => {
    const input = sine(1, 220)
    const output = render(new TimeStretcher([input], RATE, 800, 1), 4000)
    for (let i = 0; i < 4000; i += 1) expect(output[i]).toBeCloseTo(input[800 + i], 5)
  })

  it.each([0.5, 0.75, 1.25])('keeps the pitch at speed %f', (rate) => {
    const input = sine(4, 330)
    const output = render(new TimeStretcher([input], RATE, 0, rate), 2.5 * RATE)
    expect(frequencyOf(output.subarray(RATE / 10))).toBeCloseTo(330, -0.5)
  })

  it('plays a click track at the speed asked, clicks where they belong', () => {
    // a click every 0.5 s at speed 0.75: one every 2/3 s
    const input = new Float32Array(6 * RATE)
    for (let click = 0; click < 12; click += 1) {
      for (let i = 0; i < 40; i += 1) input[click * RATE * 0.5 + i] = Math.sin(i / 3) * (1 - i / 40)
    }
    const stretcher = new TimeStretcher([input], RATE, 0, 0.75)
    const output = render(stretcher, 6 * RATE)
    for (let click = 1; click < 8; click += 1) {
      const expected = (click * 0.5) / 0.75
      const from = Math.round((expected - 0.1) * RATE)
      let peakAt = from
      for (let i = from; i < from + 0.2 * RATE; i += 1)
        if (Math.abs(output[i]) > Math.abs(output[peakAt])) peakAt = i
      expect(Math.abs(peakAt / RATE - expected)).toBeLessThan(0.03)
    }
    expect(stretcher.position() / RATE).toBeCloseTo(6 * 0.75, 1)
  })

  it('continues at a new speed without starting over', () => {
    const input = sine(4, 220)
    const stretcher = new TimeStretcher([input], RATE, 0, 1)
    render(stretcher, RATE)
    stretcher.rate = 0.5
    render(stretcher, RATE)
    expect(stretcher.position() / RATE).toBeCloseTo(1.5, 1)
  })
})

describe('recording timeline', () => {
  it('starts the recording where the clock is, then lets it run', () => {
    const timeline = new RecordingTimeline()
    expect(timeline.follow({ time: 10, position: 4, rate: 1 }, [])).toEqual([
      { kind: 'clear', time: 10 },
      { kind: 'play', time: 10, position: 4, rate: 1 },
    ])
    expect(
      timeline.follow({ time: 10.5, position: 4.5, rate: 1 }, [{ time: 11, position: 5, rate: 1 }]),
    ).toEqual([])
    expect(timeline.positionAt(12)).toBeCloseTo(6)
  })

  it('schedules a jump back for a loop ahead, once', () => {
    const timeline = new RecordingTimeline()
    timeline.follow({ time: 0, position: 8, rate: 1 }, [])
    const actions = timeline.follow({ time: 1.7, position: 9.7, rate: 1 }, [
      { time: 2, position: 8, rate: 1 },
    ])
    expect(actions).toEqual([
      { kind: 'clear', time: 2 },
      { kind: 'play', time: 2, position: 8, rate: 1 },
    ])
    expect(
      timeline.follow({ time: 1.8, position: 9.8, rate: 1 }, [{ time: 2, position: 8, rate: 1 }]),
    ).toEqual([])
    // after the jump the clock agrees with it
    expect(timeline.follow({ time: 2.1, position: 8.1, rate: 1 }, [])).toEqual([])
  })

  it('starts again from the clock after a jump or a speed change, dropping what was planned', () => {
    const timeline = new RecordingTimeline()
    timeline.follow({ time: 0, position: 0, rate: 1 }, [{ time: 2, position: 0, rate: 1 }])
    const jumped = timeline.follow({ time: 1, position: 20, rate: 1 }, [])
    expect(jumped).toEqual([
      { kind: 'clear', time: 1 },
      { kind: 'play', time: 1, position: 20, rate: 1 },
    ])
    expect(timeline.positionAt(3)).toBeCloseTo(22)
    const slower = timeline.follow({ time: 1.5, position: 20.5, rate: 0.5 }, [])
    expect(slower.at(-1)).toEqual({ kind: 'play', time: 1.5, position: 20.5, rate: 0.5 })
    expect(timeline.positionAt(2.5)).toBeCloseTo(21)
    timeline.stop()
    expect(timeline.playing).toBe(false)
  })
})

describe('waveform', () => {
  it('keeps peaks per slice and finds where the music starts', () => {
    const rate = 8000
    const samples = new Float32Array(rate * 2)
    for (let i = rate; i < samples.length; i += 1) samples[i] = 0.5 * Math.sin(i / 5)
    const peaks = computePeaks([samples], rate)
    expect(peaks.length).toBe(2 * PEAKS_PER_SECOND)
    expect(peakBetween(peaks, 0, 0.9)).toBe(0)
    expect(peakBetween(peaks, 1, 2)).toBeCloseTo(0.5, 2)
    expect(firstSound(peaks)).toBeCloseTo(1, 1)
    expect(firstSound(new Float32Array(10))).toBe(0)
  })
})

describe('recording link', () => {
  it('accepts a saved link and refuses anything else', () => {
    const hash = 'a'.repeat(64)
    expect(
      validLink({
        name: 'take.mp3',
        hash,
        anchors: [
          [0, 1.5],
          ['x', 2],
        ],
        volume: 2,
      }),
    ).toMatchObject({
      name: 'take.mp3',
      anchors: [[0, 1.5]],
      volume: 1,
      songVolume: 0.5,
      enabled: true,
      muted: false,
      solo: false,
    })
    expect(validLink({ name: 'take.mp3', hash, muted: true, solo: 'yes' })).toMatchObject({
      muted: true,
      solo: false,
    })
    expect(validLink({ name: 'take.mp3', hash: 'nope' })).toBeNull()
    expect(validLink(null)).toBeNull()
  })
})

describe('the recording in the sequencer', () => {
  it('mutes and solos together with the tracks', () => {
    const link = { volume: 0.8, songVolume: 0.5, muted: false, solo: false }
    expect(mixLevels(link, false)).toEqual({ recording: 0.8, song: 0.5 })
    expect(mixLevels({ ...link, muted: true }, false)).toEqual({ recording: 0, song: 0.5 })
    expect(mixLevels({ ...link, solo: true }, false)).toEqual({ recording: 0.8, song: 0 })
    // A soloed track silences the recording, unless that is soloed too.
    expect(mixLevels(link, true)).toEqual({ recording: 0, song: 0.5 })
    expect(mixLevels({ ...link, solo: true }, true)).toEqual({ recording: 0.8, song: 0.5 })
    expect(mixLevels({ ...link, solo: true, muted: true }, false)).toEqual({ recording: 0, song: 0 })
  })

  it('draws each bar the part of the recording it plays', () => {
    // 2 s: silence, then half level, then full level from 1.5 s.
    const peaks = new Float32Array(2 * PEAKS_PER_SECOND)
    peaks.fill(0.25, PEAKS_PER_SECOND)
    peaks.fill(0.5, 1.5 * PEAKS_PER_SECOND)
    // The first bar starts before the recording; the third has no place in it.
    const path = barWavePath(peaks, [{ from: -1, to: 1 }, { from: 1, to: 2 }, undefined], 8, 20)
    const columns = [...path.matchAll(/M(\d+) [\d.]+h1.5v([\d.]+)/g)].map(([, x, size]) => [+x, +size])
    expect(columns).toEqual([
      [4, 1],
      [6, 1],
      [8, 8],
      [10, 8],
      [12, 16],
      [14, 16],
    ])
  })
})
