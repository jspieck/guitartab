import { describe, expect, it } from 'vitest'
import {
  expectedPitches,
  judgeBeats,
  listeningTrainerStep,
  pitchesMatch,
  summarize,
  summarizeBy,
  type ExpectedBeat,
  type PlayedOnset,
} from '../src/utils/performanceScore'
import { NoteListener, playedOnset } from '../src/utils/noteDetection'
import { feed, onOneString, renderClip, SAMPLE_RATE } from './helpers/pluckedClips'

function beat(index: number, time: number, pitches: number[], blockId = 0): ExpectedBeat {
  return { id: `0:${blockId}:${index}`, blockId, beatId: index, time, pitches }
}

const midi = (time: number, ...pitches: number[]): PlayedOnset => ({ time, pitches })

describe('judgeBeats', () => {
  it('calls each beat hit, early, late, wrong or missed', () => {
    const expected = [
      beat(0, 1, [40]),
      beat(1, 1.5, [42]),
      beat(2, 2, [43]),
      beat(3, 2.5, [45]),
      beat(4, 3, [47]),
    ]
    const played = [midi(1.02, 40), midi(1.38, 42), midi(2.15, 43), midi(2.51, 46)]
    const result = judgeBeats(expected, played)
    expect(result.map((judgement) => judgement.verdict)).toEqual(['hit', 'early', 'late', 'wrong', 'missed'])
    expect(result.map((judgement) => judgement.offsetMs)).toEqual([20, -120, 150, 10, null])
  })

  it('gives each onset to one beat only, the closest first', () => {
    // a fast run of the same note: two onsets for three beats
    const expected = [beat(0, 1, [52]), beat(1, 1.1, [52]), beat(2, 1.2, [52])]
    const result = judgeBeats(expected, [midi(1.09, 52), midi(1.21, 52)])
    expect(result.map((judgement) => judgement.verdict)).toEqual(['missed', 'hit', 'hit'])
  })

  it('needs (nearly) all notes of a MIDI chord', () => {
    const chord = [40, 47, 52, 56, 59, 64]
    expect(judgeBeats([beat(0, 1, chord)], [midi(1, 40, 47, 52, 56, 59)])[0].verdict).toBe('hit')
    expect(judgeBeats([beat(0, 1, chord)], [midi(1, 40, 47, 52, 56)])[0].verdict).toBe('wrong')
    expect(judgeBeats([beat(0, 1, [45, 52, 57])], [midi(1, 45, 52)])[0].verdict).toBe('wrong')
  })

  it('takes any onset for a beat without pitches (dead notes, drums on a microphone)', () => {
    expect(judgeBeats([beat(0, 1, [])], [{ time: 1.03, pitches: [] }])[0].verdict).toBe('hit')
  })

  it('forgives a microphone an octave, MIDI not', () => {
    const heard = { time: 1, pitches: [52.1], chroma: new Array(12).fill(0) }
    expect(pitchesMatch([40], heard, { octaveTolerant: true, chordThreshold: 0.8 })).toBe(true)
    expect(pitchesMatch([40], heard, { octaveTolerant: false, chordThreshold: 0.8 })).toBe(false)
    expect(pitchesMatch([41], heard, { octaveTolerant: true, chordThreshold: 0.8 })).toBe(false)
  })
})

describe('summaries', () => {
  it('counts verdicts; early and late are worth half', () => {
    const summary = summarize([
      { verdict: 'hit', offsetMs: 10 },
      { verdict: 'hit', offsetMs: -20 },
      { verdict: 'late', offsetMs: 130 },
      { verdict: 'missed', offsetMs: null },
    ])
    expect(summary).toMatchObject({ total: 4, hit: 2, late: 1, missed: 1, accuracy: 0.625, meanOffsetMs: 40 })
    expect(summarize([]).accuracy).toBeNull()
  })

  it('groups by section', () => {
    const groups = summarizeBy(
      [
        { blockId: 0, verdict: 'hit' as const, offsetMs: 0 },
        { blockId: 1, verdict: 'missed' as const, offsetMs: null },
        { blockId: 4, verdict: 'hit' as const, offsetMs: 0 },
      ],
      (judgement) => (judgement.blockId < 4 ? 'Intro' : 'Verse'),
    )
    expect(groups.map(({ key, summary }) => [key, summary.accuracy])).toEqual([
      ['Intro', 0.5],
      ['Verse', 1],
    ])
  })
})

describe('listeningTrainerStep', () => {
  const options = { targetAccuracy: 0.9, step: 0.05, maxRate: 1, minRate: 0.5 }

  it('goes up after a good pass, down after two bad ones', () => {
    expect(listeningTrainerStep(0.7, 0.95, 1, options)).toEqual({ rate: 0.75, badPasses: 0 })
    expect(listeningTrainerStep(0.7, 0.6, 0, options)).toEqual({ rate: 0.7, badPasses: 1 })
    expect(listeningTrainerStep(0.7, 0.6, 1, options)).toEqual({ rate: 0.65, badPasses: 0 })
  })

  it('stays inside its limits and ignores empty passes', () => {
    expect(listeningTrainerStep(1, 1, 0, options).rate).toBe(1)
    expect(listeningTrainerStep(0.98, 1, 0, options).rate).toBe(1)
    expect(listeningTrainerStep(0.5, 0, 1, options).rate).toBe(0.5)
    expect(listeningTrainerStep(0.7, null, 1, options)).toEqual({ rate: 0.7, badPasses: 1 })
  })
})

describe('expectedPitches', () => {
  const tuning = [40, 45, 50, 55, 59, 64]

  it('reads fretted notes with the capo, skips tied ones', () => {
    const beatData = { notes: [{ fret: 3 }, null, { fret: 2, tied: true }, { fret: 0 }] }
    expect(expectedPitches(beatData, tuning, 2)).toEqual([45, 57])
  })

  it('distinguishes rests, ties only, dead notes and keyboard notes', () => {
    expect(expectedPitches({ notes: [] }, tuning, 0)).toBeNull()
    expect(expectedPitches({ notes: [{ fret: 5, tied: true }] }, tuning, 0)).toBeNull()
    expect(expectedPitches({ notes: [{ fret: 0, dead: true }] }, tuning, 0)).toEqual([])
    expect(expectedPitches({ notes: [], otherNotes: [{ height: 72 }, { height: 76 }] }, tuning, 0)).toEqual([
      72, 76,
    ])
    expect(expectedPitches({ notes: [{ fret: 38 }] }, tuning, 0, { drums: true })).toEqual([38])
    expect(expectedPitches({ notes: [{ fret: 38 }] }, tuning, 0, { drums: true, pitched: false })).toEqual([])
  })
})

describe('a played riff, end to end', () => {
  /** What micInput does: onsets from the detector, a frame 30 ms later analysed. */
  function listen(clip: Float32Array, latency: number): PlayedOnset[] {
    const heard: PlayedOnset[] = []
    const listener = new NoteListener(SAMPLE_RATE, (frame, note) =>
      heard.push(playedOnset(frame / SAMPLE_RATE - latency, note)),
    )
    feed(clip, (block, frame) => (listener.push(block, frame), []))
    return heard
  }

  // the riff the e2e tests use (frets 0, 2, 3 on the low E) and two chords, at 120 bpm eighths
  const part = [
    { time: 0.5, pitches: [40] },
    { time: 0.75, pitches: [42] },
    { time: 1.0, pitches: [43] },
    { time: 1.25, pitches: [40] },
    { time: 1.5, pitches: [40, 47, 52, 56, 59, 64] },
    { time: 2.5, pitches: [45, 52, 57, 60, 64] },
  ]
  const expected = part.map((note, index) => beat(index, note.time, note.pitches))
  const options = { hitWindow: 0.07, lateWindow: 0.2, octaveTolerant: true, chordThreshold: 0.8 }

  it('scores a clean take as all hits, with the latency taken off', () => {
    const latency = 0.12
    const clip = renderClip(
      onOneString(part.map((note) => ({ time: note.time + latency, pitches: note.pitches, strum: 0.008 }))),
      3.5,
      { noise: 0.004 },
    )
    const result = judgeBeats(expected, listen(clip, latency), options)
    expect(result.map((judgement) => judgement.verdict)).toEqual(Array(part.length).fill('hit'))
    expect(Math.max(...result.map((judgement) => Math.abs(judgement.offsetMs!)))).toBeLessThan(25)
  })

  it('hears a dragged note, a wrong chord and a skipped note', () => {
    const played = [
      { time: 0.5, pitches: [40] },
      { time: 0.88, pitches: [42] }, // 130 ms late
      { time: 1.0, pitches: [43] },
      // the second E skipped
      { time: 1.5, pitches: [40, 47, 52, 55, 59, 64], strum: 0.008 }, // E minor instead of E major
      { time: 2.5, pitches: [45, 52, 57, 60, 64], strum: 0.008 },
    ]
    const result = judgeBeats(expected, listen(renderClip(onOneString(played), 3.5), 0), options)
    expect(result.map((judgement) => judgement.verdict)).toEqual([
      'hit',
      'late',
      'hit',
      'missed',
      'wrong',
      'hit',
    ])
    expect(result[1].offsetMs).toBeGreaterThan(110)
  })
})
