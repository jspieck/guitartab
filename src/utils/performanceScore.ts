/**
 * Scoring a performance (Big win 37): the beats the tab expects (with the audio time each
 * sounds) against the onsets the player made (microphone or MIDI), beat by beat: hit, early,
 * late, wrong notes or missed, and a score per pass and per section. Pure, so recorded and
 * synthetic clips test it without a browser.
 */

export type Verdict = 'hit' | 'early' | 'late' | 'wrong' | 'missed'

/** A beat of the player's part the way scoring sees it. */
export interface ExpectedBeat {
  /** unique within a session (the scheduler's sequence index, bar and beat) */
  id: string
  blockId: number
  beatId: number
  /** audio-clock seconds at which the beat sounds */
  time: number
  /** sorted MIDI pitches; empty when any onset counts (dead notes, drums on a microphone) */
  pitches: number[]
}

/** Something the player played. */
export interface PlayedOnset {
  /** audio-clock seconds, the input latency already taken off */
  time: number
  /** MIDI: the keys pressed together; microphone: the detected fundamental, if any */
  pitches: number[]
  /** microphone: energy per pitch class (C = 0), for chords */
  chroma?: readonly number[]
}

export interface BeatJudgement {
  id: string
  blockId: number
  beatId: number
  verdict: Verdict
  /** played minus expected, in ms (null when nothing was played for it) */
  offsetMs: number | null
}

export interface ScoringOptions {
  /** an onset this close (seconds) is a hit */
  hitWindow: number
  /** further away than this (seconds) it doesn't belong to the beat */
  lateWindow: number
  /** pitch detection may be an octave off (microphone); MIDI is exact */
  octaveTolerant: boolean
  /** cosine similarity of the chroma with the chord's pitch classes that counts as the chord */
  chordThreshold: number
}

export const DEFAULT_SCORING: ScoringOptions = {
  hitWindow: 0.07,
  lateWindow: 0.2,
  octaveTolerant: false,
  chordThreshold: 0.8,
}

const pitchClass = (pitch: number): number => ((Math.round(pitch) % 12) + 12) % 12

/** How many of a chord's notes may be missing and it still counts (2 → 0, 3 → 0, 4–7 → 1, 8 → 2). */
function allowedMissing(count: number): number {
  return Math.floor(count / 4)
}

/** 12 pitch-class weights of a set of pitches, as a unit vector. */
export function chordTemplate(pitches: readonly number[]): number[] {
  const template = new Array<number>(12).fill(0)
  for (const pitch of pitches) template[pitchClass(pitch)] = 1
  const length = Math.hypot(...template)
  return length > 0 ? template.map((value) => value / length) : template
}

/** Cosine similarity of two 12-bin vectors (0 when either is silent). */
export function chromaSimilarity(a: readonly number[], b: readonly number[]): number {
  let dot = 0
  let lengthA = 0
  let lengthB = 0
  for (let index = 0; index < 12; index += 1) {
    dot += (a[index] ?? 0) * (b[index] ?? 0)
    lengthA += (a[index] ?? 0) ** 2
    lengthB += (b[index] ?? 0) ** 2
  }
  return lengthA > 0 && lengthB > 0 ? dot / Math.sqrt(lengthA * lengthB) : 0
}

function samePitch(expected: number, played: number, octaveTolerant: boolean): boolean {
  if (Math.round(expected) === Math.round(played)) return true
  return octaveTolerant && pitchClass(expected) === pitchClass(played) && Math.abs(expected - played) <= 12.5
}

/** Whether an onset plays the beat's notes. */
export function pitchesMatch(
  expected: readonly number[],
  onset: PlayedOnset,
  options: Pick<ScoringOptions, 'octaveTolerant' | 'chordThreshold'> = DEFAULT_SCORING,
): boolean {
  if (expected.length === 0) return true
  const classes = new Set(expected.map(pitchClass))
  if (onset.chroma != null && classes.size > 1) {
    // a strum on a microphone: the chord's pitch classes, octaves don't matter
    return chromaSimilarity(onset.chroma, chordTemplate(expected)) >= options.chordThreshold
  }
  if (onset.pitches.length === 0) {
    // no clear fundamental: the chroma's strongest pitch class decides a single note
    if (onset.chroma == null) return false
    const strongest = onset.chroma.indexOf(Math.max(...onset.chroma))
    return classes.size === 1 && classes.has(strongest)
  }
  if (onset.chroma != null || expected.length === 1 || classes.size === 1) {
    // one detected pitch (microphone) or a single expected note: one of them has to agree
    return onset.pitches.some((played) =>
      expected.some((pitch) => samePitch(pitch, played, options.octaveTolerant)),
    )
  }
  // MIDI chords: (nearly) every note
  const found = expected.filter((pitch) =>
    onset.pitches.some((played) => samePitch(pitch, played, options.octaveTolerant)),
  ).length
  return found >= expected.length - allowedMissing(expected.length)
}

function timingVerdict(offset: number, options: ScoringOptions): Verdict {
  if (Math.abs(offset) <= options.hitWindow) return 'hit'
  return offset < 0 ? 'early' : 'late'
}

/**
 * Pairs beats with onsets, closest pairs first, so a fast run doesn't hand one note's onset
 * to its neighbour: each onset serves at most one beat. A beat without a matching onset is
 * "wrong" when something else was played near it, otherwise "missed".
 */
export function judgeBeats(
  expected: readonly ExpectedBeat[],
  onsets: readonly PlayedOnset[],
  options: ScoringOptions = DEFAULT_SCORING,
): BeatJudgement[] {
  const pairs: { beat: number; onset: number; distance: number }[] = []
  const byTime = onsets.map((onset, index) => ({ onset, index })).sort((a, b) => a.onset.time - b.onset.time)
  let first = 0
  const beatsByTime = expected
    .map((beat, index) => ({ beat, index }))
    .sort((a, b) => a.beat.time - b.beat.time)
  for (const { beat, index } of beatsByTime) {
    while (first < byTime.length && byTime[first].onset.time < beat.time - options.lateWindow) first += 1
    for (
      let at = first;
      at < byTime.length && byTime[at].onset.time <= beat.time + options.lateWindow;
      at += 1
    ) {
      if (pitchesMatch(beat.pitches, byTime[at].onset, options)) {
        pairs.push({
          beat: index,
          onset: byTime[at].index,
          distance: Math.abs(byTime[at].onset.time - beat.time),
        })
      }
    }
  }
  pairs.sort((a, b) => a.distance - b.distance)
  const onsetOf = new Map<number, number>()
  const usedOnsets = new Set<number>()
  for (const pair of pairs) {
    if (onsetOf.has(pair.beat) || usedOnsets.has(pair.onset)) continue
    onsetOf.set(pair.beat, pair.onset)
    usedOnsets.add(pair.onset)
  }

  return expected.map((beat, index) => {
    const base = { id: beat.id, blockId: beat.blockId, beatId: beat.beatId }
    const matched = onsetOf.get(index)
    if (matched != null) {
      const offset = onsets[matched].time - beat.time
      return { ...base, verdict: timingVerdict(offset, options), offsetMs: Math.round(offset * 1000) }
    }
    // the nearest onset nobody used, if it is close enough to have been meant for this beat
    let nearest: number | null = null
    onsets.forEach((onset, onsetIndex) => {
      const offset = onset.time - beat.time
      if (usedOnsets.has(onsetIndex) || Math.abs(offset) > options.lateWindow) return
      if (nearest == null || Math.abs(offset) < Math.abs(nearest)) nearest = offset
    })
    return nearest == null
      ? { ...base, verdict: 'missed' as const, offsetMs: null }
      : { ...base, verdict: 'wrong' as const, offsetMs: Math.round((nearest as number) * 1000) }
  })
}

export interface ScoreSummary {
  total: number
  hit: number
  early: number
  late: number
  wrong: number
  missed: number
  /** 0…1: a hit counts fully, early or late half; null without beats */
  accuracy: number | null
  /** mean offset of the early and late and hit beats in ms (negative: ahead of the beat) */
  meanOffsetMs: number | null
}

export function summarize(judgements: readonly Pick<BeatJudgement, 'verdict' | 'offsetMs'>[]): ScoreSummary {
  const summary: ScoreSummary = {
    total: judgements.length,
    hit: 0,
    early: 0,
    late: 0,
    wrong: 0,
    missed: 0,
    accuracy: null,
    meanOffsetMs: null,
  }
  let offsetSum = 0
  let timed = 0
  for (const { verdict, offsetMs } of judgements) {
    summary[verdict] += 1
    if (verdict !== 'wrong' && verdict !== 'missed' && offsetMs != null) {
      offsetSum += offsetMs
      timed += 1
    }
  }
  if (summary.total > 0)
    summary.accuracy = (summary.hit + 0.5 * (summary.early + summary.late)) / summary.total
  if (timed > 0) summary.meanOffsetMs = Math.round(offsetSum / timed)
  return summary
}

/** Summaries grouped by a key (a section's first bar, say), in the order the keys first appear. */
export function summarizeBy<T extends Pick<BeatJudgement, 'verdict' | 'offsetMs'>>(
  judgements: readonly T[],
  keyOf: (judgement: T) => string | number | null,
): { key: string | number; summary: ScoreSummary }[] {
  const groups = new Map<string | number, T[]>()
  for (const judgement of judgements) {
    const key = keyOf(judgement)
    if (key == null) continue
    const group = groups.get(key)
    if (group) group.push(judgement)
    else groups.set(key, [judgement])
  }
  return [...groups].map(([key, group]) => ({ key, summary: summarize(group) }))
}

export interface ListeningTrainerStep {
  rate: number
  /** bad passes in a row so far */
  badPasses: number
}

/**
 * The speed trainer that listens: one step up after a pass at or above the target accuracy,
 * one step down after two bad passes in a row, never past `maxRate` or below `minRate`.
 */
export function listeningTrainerStep(
  rate: number,
  accuracy: number | null,
  badPasses: number,
  options: { targetAccuracy: number; step: number; maxRate: number; minRate: number },
): ListeningTrainerStep {
  const round = (value: number) => Math.round(value * 100) / 100
  // a pass without any beat of the part says nothing
  if (accuracy == null) return { rate, badPasses }
  if (accuracy >= options.targetAccuracy) {
    return {
      rate: rate >= options.maxRate ? rate : Math.min(options.maxRate, round(rate + options.step)),
      badPasses: 0,
    }
  }
  if (badPasses + 1 >= 2) {
    return { rate: Math.max(options.minRate, round(rate - options.step)), badPasses: 0 }
  }
  return { rate, badPasses: badPasses + 1 }
}

/** A beat's notes as scoring expects them. */
export interface ExpectedNotesSource {
  notes?: readonly ({ fret: number; tied?: boolean; dead?: boolean; graceObj?: unknown } | null | undefined)[]
  otherNotes?: readonly { height: number; tied?: boolean }[]
}

/**
 * The pitches a player starts on a beat: fretted notes (`tuning[string] + capo + fret`; drums:
 * the drum key) and the notes without a string (keyboard parts). Tied notes keep ringing, so
 * they aren't played again; dead notes have no pitch. `null`: nothing to play on this beat
 * (a rest, or only tied notes). An empty list: play anything (dead notes only, or drums on a
 * microphone).
 */
export function expectedPitches(
  beat: ExpectedNotesSource | null | undefined,
  tuning: readonly number[],
  capo: number,
  options: { drums?: boolean; pitched?: boolean } = {},
): number[] | null {
  if (beat == null) return null
  const pitches = new Set<number>()
  let played = false
  ;(beat.notes ?? []).forEach((note, string) => {
    if (note == null || note.tied || note.fret == null || note.fret < 0) return
    played = true
    if (note.dead) return
    pitches.add(options.drums ? note.fret : (tuning[string] ?? 0) + capo + note.fret)
  })
  for (const note of beat.otherNotes ?? []) {
    if (note.tied) continue
    played = true
    pitches.add(note.height)
  }
  if (!played) return null
  if (options.pitched === false) return []
  return [...pitches].sort((a, b) => a - b)
}
