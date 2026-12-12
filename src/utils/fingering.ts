/**
 * Choosing strings and frets for pitches so a passage is easy to play (audit Big win 40).
 * Pure: the arrange commands (`services/arrange/`) turn song beats into `PlanBeat`s, plan
 * them here and write the result back.
 *
 * Each beat's notes can sit on the neck in a few ways (one note per string, every fret
 * between 0 and `maxFret` above the capo). A placement costs by itself (fret span of the
 * hand, height on the neck, notes moved off their old string) and against the beat before
 * it (moving the hand, a tie or a slide that would change string). A dynamic program over
 * the beats (Viterbi) finds the cheapest path through all of them, so a passage stays in one
 * position instead of jumping to the lowest fret of every single beat.
 */

export interface FretInstrument {
  /** Open-string pitch (MIDI) per string, lowest string first. */
  tuning: readonly number[]
  capo: number
  /** Highest fret above the capo a note may use. */
  maxFret: number
}

export interface PlanNote {
  /** Sounding pitch (MIDI). */
  pitch: number
  /** The string it is on now: moving it elsewhere costs `FingeringOptions.keepStrings`. */
  string?: number
  /** Must stay on this string (a tie from before the planned passage, say). */
  fixedString?: number
  /** Tied from the same pitch in the previous planned beat: it must keep that note's string. */
  tied?: boolean
  /** A natural harmonic: `pitch` is what it sounds, played at a node (see `harmonicNode`). */
  harmonic?: boolean
  /** Slides or hammers/pulls into the next beat: that beat should use the same string. */
  legato?: boolean
}

export interface PlanBeat {
  notes: PlanNote[]
  /** Strings another voice is using at this time. */
  blocked?: ReadonlySet<number>
}

export interface FingeringOptions {
  /** Keep the hand around this fret ("same sound, other position"); null = lowest is best. */
  target?: number | null
  /** Cost of moving a note off its `string` (keeps a tab recognisable after a retune). */
  keepStrings?: number
  /** A beginner's version: stronger pull towards open strings and the first frets. */
  easy?: boolean
}

export interface Placement {
  string: number
  fret: number
  /** Played as a natural harmonic at this node (a `harmonic` note that found one). */
  harmonic?: boolean
}

export interface FingeringPlan {
  /** Per beat, per note (same order as `PlanBeat.notes`): where it goes, or null when it had to be left out. */
  placements: (Placement | null)[][]
  /** Notes left out (more notes than strings, or no free string for them). */
  dropped: number
  /** Total cost of the path (lower is easier). */
  cost: number
}

interface Candidate {
  places: (Placement | null)[]
  cost: number
  /** Lowest fretted fret (the index finger), null when every note is open. */
  position: number | null
}

/** How many placements of one beat the dynamic program considers. */
const CANDIDATES_PER_BEAT = 32
/** A natural harmonic played as a fretted note (it keeps its pitch, not its sound). */
const LOST_HARMONIC_COST = 10
/** Leaving a note out (only ever to keep a tie on its string). */
const DROP_COST = 60
/** No path may use this; ties that change string, for one. */
const IMPOSSIBLE = 1e9

/** Fret of `pitch` on `string`, or null when it isn't on the neck there. */
export function fretOf(pitch: number, string: number, instrument: FretInstrument): number | null {
  const fret = pitch - instrument.tuning[string] - instrument.capo
  return fret >= 0 && fret <= instrument.maxFret ? fret : null
}

/** Natural harmonics by node fret: semitones above the open string they sound. */
export const HARMONIC_NODES: Readonly<Record<number, number>> = {
  12: 12,
  7: 19,
  19: 19,
  5: 24,
  24: 24,
  4: 28,
  9: 28,
  16: 28,
}
/** The node to play for a harmonic `interval` semitones above the open string (lowest-hanging first). */
const NODE_FOR_INTERVAL: Readonly<Record<number, number>> = { 12: 12, 19: 7, 24: 5, 28: 4 }

/** The fret of the node that sounds `interval` above the open string, or null. */
export function harmonicNode(interval: number): number | null {
  return NODE_FOR_INTERVAL[interval] ?? null
}

/** Lowest and highest pitch the instrument can play. */
export function pitchRange(instrument: FretInstrument): [number, number] {
  const opens = instrument.tuning.map((open) => open + instrument.capo)
  return [Math.min(...opens), Math.max(...opens) + instrument.maxFret]
}

/** `pitch` moved by octaves into the instrument's range (unchanged when it already fits). */
export function foldIntoRange(pitch: number, instrument: FretInstrument): number {
  const [low, high] = pitchRange(instrument)
  let folded = pitch
  while (folded < low) folded += 12
  while (folded > high && folded - 12 >= low) folded -= 12
  return folded
}

function spanCost(span: number): number {
  if (span <= 3) return span * 0.5
  if (span === 4) return 3
  if (span === 5) return 7
  return 15 + (span - 5) * 6
}

function placementCost(beat: PlanBeat, places: (Placement | null)[], options: FingeringOptions): Candidate {
  // A harmonic is touched, not pressed: like an open string for the hand.
  const fretted = places.filter(
    (place): place is Placement => place != null && place.fret > 0 && !place.harmonic,
  )
  const frets = fretted.map((place) => place.fret)
  const position = frets.length > 0 ? Math.min(...frets) : null
  const span = frets.length > 0 ? Math.max(...frets) - Math.min(...frets) : 0
  let cost = spanCost(span)
  const target = options.target
  if (target == null) {
    // Lower is easier, high up the neck more so; open strings cost nothing.
    const height = options.easy ? 0.6 : 0.15
    for (const fret of frets) cost += fret * height + Math.max(0, fret - 12) * 0.3
  } else {
    // A four-fret box from the target fret; open strings pull the hand away from it.
    for (const place of places) {
      if (place == null || place.harmonic) continue
      if (place.fret === 0) cost += target >= 3 ? 1.5 : 0
      else if (place.fret < target) cost += (target - place.fret) * 1.2
      else if (place.fret > target + 3) cost += (place.fret - target - 3) * 1.2
    }
  }
  const keep = options.keepStrings ?? 0
  places.forEach((place, i) => {
    const note = beat.notes[i]
    if (place != null && note.string != null && place.string !== note.string) cost += keep
    // A harmonic played as a fretted note loses its sound: only when no node is left.
    if (place != null && note.harmonic && !place.harmonic) cost += LOST_HARMONIC_COST
  })
  return { places, cost, position }
}

/** The beat's notes on distinct free strings, cheapest first; notes without a place are left out (null). */
function beatCandidates(beat: PlanBeat, instrument: FretInstrument, options: FingeringOptions): Candidate[] {
  const strings = instrument.tuning.map((_, string) => string)
  const choices = beat.notes.map((note) =>
    strings.flatMap((string) => {
      if (beat.blocked?.has(string)) return []
      if (note.fixedString != null && string !== note.fixedString) return []
      if (note.harmonic) {
        const node = harmonicNode(note.pitch - instrument.tuning[string] - instrument.capo)
        if (node != null) return [{ string, fret: node, harmonic: true }]
      }
      const fret = fretOf(note.pitch, string, instrument)
      return fret == null ? [] : [{ string, fret }]
    }),
  )
  // Notes that can't go anywhere at all are left out first; then, while the rest still don't
  // fit (two notes wanting the only string they have), a note the chord can spare most.
  const active = beat.notes.map((_, i) => choices[i].length > 0)
  for (;;) {
    const found = enumerate(beat, choices, active, options)
    if (found.length > 0 || !active.some(Boolean)) return found
    let drop = -1
    let dropScore = Infinity
    active.forEach((on, i) => {
      if (!on) return
      const score = spareScore(beat, active, i) + choices[i].length
      if (score < dropScore) {
        drop = i
        dropScore = score
      }
    })
    active[drop] = false
  }
}

/**
 * How much a chord needs note `i`: a doubled pitch class (another octave of it sounds) can
 * go, the bass note and a tie should stay.
 */
function spareScore(beat: PlanBeat, active: boolean[], i: number): number {
  const pitch = beat.notes[i].pitch
  const others = beat.notes.filter((_, k) => k !== i && active[k]).map((note) => note.pitch)
  let score = 0
  if (!others.some((other) => (other - pitch) % 12 === 0)) score += 100
  if (others.every((other) => other > pitch)) score += 50
  if (beat.notes[i].tied) score += 200
  return score
}

function enumerate(
  beat: PlanBeat,
  choices: Placement[][],
  active: boolean[],
  options: FingeringOptions,
): Candidate[] {
  const found: Candidate[] = []
  const mayDrop = beat.notes.some((note) => note.tied)
  const used = new Set<number>()
  const places: (Placement | null)[] = choices.map(() => null)
  const walk = (index: number) => {
    if (index === choices.length) {
      const candidate = placementCost(beat, [...places], options)
      candidate.cost += places.filter((place, i) => place == null && active[i]).length * DROP_COST
      found.push(candidate)
      return
    }
    if (!active[index]) {
      walk(index + 1)
      return
    }
    // Beside a tie a note may be left out: the tie must keep its string (see transitionCost).
    if (mayDrop && !beat.notes[index].tied) {
      walk(index + 1)
    }
    for (const place of choices[index]) {
      if (used.has(place.string)) continue
      used.add(place.string)
      places[index] = place
      walk(index + 1)
      places[index] = null
      used.delete(place.string)
    }
  }
  walk(0)
  found.sort((a, b) => a.cost - b.cost)
  return found.slice(0, CANDIDATES_PER_BEAT)
}

/** Frets the hand reaches without moving: the index finger's fret and three more. */
const HAND_WIDTH = 3

/**
 * Where the hand is for `to` coming from `hand` (the index finger's fret): it stays while the
 * beat's frets fit in its reach, otherwise it moves just as far as needed.
 */
function nextHand(hand: number | null, to: Candidate): number | null {
  if (to.position == null) return hand
  const highest = Math.max(...to.places.map((place) => (place != null && place.fret > 0 ? place.fret : 0)))
  if (hand == null) return to.position
  if (to.position < hand) return to.position
  // As little as needed to reach the highest fret, but never past the lowest.
  if (highest > hand + HAND_WIDTH) return Math.min(to.position, highest - HAND_WIDTH)
  return hand
}

function transitionCost(
  previous: PlanBeat,
  from: Candidate,
  hand: number | null,
  beat: PlanBeat,
  to: Candidate,
  options: FingeringOptions,
): number {
  let cost = 0
  const moved = nextHand(hand, to)
  if (hand != null && moved != null && moved !== hand) {
    cost += (1 + Math.abs(moved - hand) * 0.5) * (options.easy ? 1.5 : 1)
  }
  beat.notes.forEach((note, i) => {
    const place = to.places[i]
    if (!note.tied || place == null) return
    const origin = previous.notes.findIndex((other) => other.pitch === note.pitch)
    const originPlace = origin >= 0 ? from.places[origin] : null
    if (originPlace != null && originPlace.string !== place.string) cost += IMPOSSIBLE
  })
  previous.notes.forEach((note, i) => {
    const place = from.places[i]
    if (!note.legato || place == null) return
    if (!to.places.some((other) => other?.string === place.string)) cost += 6
  })
  return cost
}

/**
 * Strings and frets for every beat, the cheapest path through all of them. Beats without
 * notes are kept (empty placements) and don't move the hand.
 */
export function planFingering(
  beats: readonly PlanBeat[],
  instrument: FretInstrument,
  options: FingeringOptions = {},
): FingeringPlan {
  const candidates = beats.map((beat) =>
    beat.notes.length === 0 ? [] : beatCandidates(beat, instrument, options),
  )
  // Viterbi over the beats that have candidates.
  const steps = candidates.flatMap((list, index) => (list.length > 0 ? [index] : []))
  type State = { total: number; hand: number | null; back: number }
  const states: State[][] = []
  steps.forEach((beatIndex, step) => {
    const list = candidates[beatIndex]
    if (step === 0) {
      states.push(list.map((one) => ({ total: one.cost, hand: one.position, back: -1 })))
      return
    }
    const previousIndex = steps[step - 1]
    const previous = candidates[previousIndex]
    const before = states[step - 1]
    states.push(
      list.map((one) => {
        let best: State = { total: Infinity, hand: one.position, back: 0 }
        previous.forEach((from, k) => {
          const total =
            before[k].total +
            transitionCost(beats[previousIndex], from, before[k].hand, beats[beatIndex], one, options) +
            one.cost
          if (total < best.total) best = { total, hand: nextHand(before[k].hand, one), back: k }
        })
        return best
      }),
    )
  })

  const chosen = new Map<number, Candidate>()
  let cost = 0
  if (steps.length > 0) {
    const last = states[states.length - 1]
    let k = last.reduce((best, state, i) => (state.total < last[best].total ? i : best), 0)
    cost = last[k].total
    for (let step = steps.length - 1; step >= 0; step -= 1) {
      chosen.set(steps[step], candidates[steps[step]][k])
      k = states[step][k].back
    }
  }
  let dropped = 0
  const placements = beats.map((beat, index) => {
    const pick = chosen.get(index)
    const places = beat.notes.map((_, i) => pick?.places[i] ?? null)
    dropped += places.filter((place) => place == null).length
    return places
  })
  return { placements, dropped, cost }
}

/** What a plan means for the player: the highest fret and how far the hand moves. */
export function planSummary(plan: FingeringPlan): { notes: number; highestFret: number; shifts: number } {
  let notes = 0
  let highestFret = 0
  let shifts = 0
  let hand: number | null = null
  for (const beat of plan.placements) {
    const frets = beat.flatMap((place) => (place != null && place.fret > 0 ? [place.fret] : []))
    notes += beat.filter((place) => place != null).length
    if (frets.length === 0) continue
    highestFret = Math.max(highestFret, ...frets)
    const position = Math.min(...frets)
    if (hand != null && Math.abs(position - hand) > 2) shifts += 1
    hand = position
  }
  return { notes, highestFret, shifts }
}
