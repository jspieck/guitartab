import { describe, expect, it } from 'vitest'
import {
  foldIntoRange,
  planFingering,
  planSummary,
  type FretInstrument,
  type PlanBeat,
} from '../src/utils/fingering'

const STANDARD = [40, 45, 50, 55, 59, 64]
const GUITAR: FretInstrument = { tuning: STANDARD, capo: 0, maxFret: 24 }
const notes = (...pitches: number[]): PlanBeat => ({ notes: pitches.map((pitch) => ({ pitch })) })

function frets(beats: PlanBeat[], instrument: FretInstrument, options = {}) {
  return planFingering(beats, instrument, options).placements.map((beat) =>
    beat.map((place) => (place == null ? 'x' : `${place.string}:${place.fret}`)).join(' '),
  )
}

describe('planFingering', () => {
  it('puts single notes and open chords in the first position', () => {
    expect(frets([notes(60)], GUITAR)).toEqual(['4:1'])
    // Open E major
    expect(frets([notes(40, 47, 52, 56, 59, 64)], GUITAR)).toEqual(['0:0 1:2 2:2 3:1 4:0 5:0'])
  })

  it('moves a riff to the position asked for, keeping its pitches', () => {
    // A minor pentatonic: A3 C4 D4 E4 G4 A4
    const riff = [57, 60, 62, 64, 67, 69].map((pitch) => notes(pitch))
    const plan = planFingering(riff, GUITAR, { target: 5 })
    for (const [i, beat] of plan.placements.entries()) {
      const place = beat[0]!
      expect(STANDARD[place.string] + place.fret).toBe(riff[i].notes[0].pitch)
      expect(place.fret).toBeGreaterThanOrEqual(5)
      expect(place.fret).toBeLessThanOrEqual(8)
    }
    const open = planFingering(riff, GUITAR)
    expect(planSummary(open).highestFret).toBeLessThanOrEqual(5)
  })

  it('stays in one position rather than taking the lowest fret of every beat', () => {
    // A phrase high on the neck with one note (B3) that also exists as an open string.
    const phrase = [notes(69), notes(71), notes(59), notes(72), notes(71)]
    const plan = planFingering(phrase, GUITAR)
    expect(planSummary(plan).shifts).toBe(0)
  })

  it('keeps a tied note on the string of the note it is tied from', () => {
    const beats: PlanBeat[] = [
      { notes: [{ pitch: 64, string: 5 }] },
      { notes: [{ pitch: 64, tied: true }, { pitch: 69 }] },
    ]
    const plan = planFingering(beats, { ...GUITAR, tuning: STANDARD }, { target: 7 })
    expect(plan.placements[1][0]!.string).toBe(plan.placements[0][0]!.string)
  })

  it('leaves strings another voice uses alone, and leaves out what has no string', () => {
    const blocked: PlanBeat = { notes: [{ pitch: 64 }], blocked: new Set([5]) }
    expect(frets([blocked], GUITAR)).toEqual(['4:5'])
    // Seven notes on six strings, and a pitch below the low E.
    expect(planFingering([notes(40, 45, 50, 55, 59, 64, 69)], GUITAR).dropped).toBe(1)
    expect(frets([notes(30)], GUITAR)).toEqual(['x'])
  })

  it('folds pitches into the instrument by octaves', () => {
    expect(foldIntoRange(30, GUITAR)).toBe(42)
    expect(foldIntoRange(100, GUITAR)).toBe(88)
    expect(foldIntoRange(50, GUITAR)).toBe(50)
  })

  it('plays natural harmonics at a node that sounds their pitch, wherever the hand is', () => {
    // E3 (52): the 12th fret of the low E string; B3 (59): the 7th fret of the low E string.
    const beats: PlanBeat[] = [
      { notes: [{ pitch: 52, harmonic: true }] },
      { notes: [{ pitch: 59, harmonic: true }] },
    ]
    const plan = planFingering(beats, GUITAR, { target: 3 })
    expect(plan.placements.map((beat) => beat[0])).toEqual([
      { string: 0, fret: 12, harmonic: true },
      { string: 0, fret: 7, harmonic: true },
    ])
    // Drop D has no node for E3: it is fretted at the same pitch.
    const dropD = planFingering([beats[0]], { ...GUITAR, tuning: [38, 45, 50, 55, 59, 64] })
    expect(dropD.placements[0][0]).toEqual({ string: 2, fret: 2 })
  })

  it('counts frets from the capo', () => {
    expect(frets([notes(42)], { ...GUITAR, capo: 2 })).toEqual(['0:0'])
  })
})

/** A small seeded random generator, so a failure can be replayed. */
function random(seed: number) {
  let state = seed >>> 0
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 2 ** 32
  }
}

const TUNINGS = [
  STANDARD,
  [38, 45, 50, 55, 59, 64], // drop D
  [38, 43, 50, 55, 59, 62], // open G
  [39, 44, 49, 54, 58, 63], // half step down
  [35, 40, 45, 50, 55, 59, 64], // 7 strings
  [28, 33, 38, 43], // bass
]

describe('planFingering properties', () => {
  it('keeps every pitch, uses each string once, stays on the neck and keeps ties (300 random passages)', () => {
    for (let run = 0; run < 300; run += 1) {
      const next = random(run + 1)
      const tuning = TUNINGS[Math.floor(next() * TUNINGS.length)]
      const instrument: FretInstrument = { tuning, capo: Math.floor(next() * 4), maxFret: 22 }
      const low = Math.min(...tuning) + instrument.capo
      const beats: PlanBeat[] = []
      for (let b = 0; b < 12; b += 1) {
        const count = 1 + Math.floor(next() * Math.min(4, tuning.length))
        const pitches = new Set<number>()
        while (pitches.size < count) pitches.add(low + Math.floor(next() * 36))
        const previous = beats[beats.length - 1]
        const tie = previous != null && next() < 0.3 ? previous.notes[0].pitch : null
        if (tie != null) pitches.delete(tie)
        const list = [...pitches].slice(0, count - (tie != null ? 1 : 0))
        beats.push({
          notes: [...(tie != null ? [{ pitch: tie, tied: true }] : []), ...list.map((pitch) => ({ pitch }))],
          blocked: next() < 0.2 ? new Set([Math.floor(next() * tuning.length)]) : undefined,
        })
      }
      const target = next() < 0.5 ? null : Math.floor(next() * 12)
      const plan = planFingering(beats, instrument, { target })
      plan.placements.forEach((places, b) => {
        const used = places.flatMap((place) => (place != null ? [place.string] : []))
        expect(new Set(used).size, `run ${run} beat ${b}: a string twice`).toBe(used.length)
        places.forEach((place, i) => {
          if (place == null) return
          expect(tuning[place.string] + instrument.capo + place.fret, `run ${run}`).toBe(
            beats[b].notes[i].pitch,
          )
          expect(place.fret).toBeGreaterThanOrEqual(0)
          expect(place.fret).toBeLessThanOrEqual(instrument.maxFret)
          expect(beats[b].blocked?.has(place.string) ?? false, `run ${run}: blocked string`).toBe(false)
          if (beats[b].notes[i].tied && b > 0) {
            const origin = beats[b - 1].notes.findIndex((note) => note.pitch === beats[b].notes[i].pitch)
            const from = plan.placements[b - 1][origin]
            // A tie into a string another voice took can't be kept; the planner gives up on it.
            if (from != null && !beats[b].blocked?.has(from.string))
              expect(place.string, `run ${run} beat ${b}: tie changed string`).toBe(from.string)
          }
        })
      })
    }
  })
})
