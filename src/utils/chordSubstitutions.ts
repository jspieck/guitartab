import { keySpelling, parseChordName, type MusicalKey, type ParsedChord } from './musicTheory'

/** What to try instead of a chord (Big win 53), by the mood it brings. Pure. */
export type Mood = 'darker' | 'jazzier' | 'tension'

export const MOODS: readonly { id: Mood; label: string }[] = [
  { id: 'darker', label: 'Darker' },
  { id: 'jazzier', label: 'Jazzier' },
  { id: 'tension', label: 'More tension' },
]

export interface Substitution {
  name: string
  /** why it works, in a few words */
  reason: string
}

/** [semitones above the chord's root, suffix, reason] */
type Idea = readonly [number, string, string]

type Kind = 'major' | 'minor' | 'dominant' | 'other'

const IDEAS: Record<Kind, Record<Mood, readonly Idea[]>> = {
  major: {
    darker: [
      [0, 'm', 'the same root in minor'],
      [9, 'm', 'its relative minor'],
      [8, '', 'borrowed from the minor key'],
      [0, '5', 'no third, neither bright nor dark'],
    ],
    jazzier: [
      [0, 'maj7', 'with its major seventh'],
      [0, '6', 'with a sixth'],
      [0, 'maj9', 'with seventh and ninth'],
      [4, 'm7', 'shares three notes with it'],
    ],
    tension: [
      [0, 'sus4', 'the third waits'],
      [0, '7', 'wants to go on'],
      [0, 'aug', 'the fifth raised'],
      [7, '7', 'pulls back to it'],
    ],
  },
  minor: {
    darker: [
      [0, 'dim', 'the fifth lowered'],
      [8, '', 'a major third below, heavier'],
      [0, 'm6', 'with a dark sixth'],
      [1, '', 'a half step above: Phrygian'],
    ],
    jazzier: [
      [0, 'm7', 'with its seventh'],
      [0, 'm9', 'with seventh and ninth'],
      [3, 'maj7', 'shares three notes with it'],
      [5, '9', 'a ninth chord a fourth up'],
    ],
    tension: [
      [0, 'sus4', 'the third waits'],
      [7, '7', 'pulls back to it'],
      [0, 'm7b5', 'unsettled, wants to go on'],
      [11, 'dim7', 'leads into it'],
    ],
  },
  dominant: {
    darker: [
      [0, 'm7', 'the same root in minor'],
      [0, 'm', 'without the pull'],
      [5, 'm', 'the minor chord it leads to'],
    ],
    jazzier: [
      [0, '9', 'with a ninth'],
      [0, '13', 'with a thirteenth'],
      [6, '7', 'the tritone substitute'],
      [7, 'm7', 'the chord usually before it'],
    ],
    tension: [
      [0, '7sus4', 'the third waits'],
      [4, 'dim7', 'the same notes without the root'],
      [0, 'aug', 'the fifth raised'],
    ],
  },
  other: {
    darker: [
      [0, 'm', 'in minor'],
      [0, 'dim', 'the fifth lowered'],
    ],
    jazzier: [
      [0, 'maj7', 'with its major seventh'],
      [0, 'm7', 'in minor with its seventh'],
    ],
    tension: [
      [0, '7', 'wants to go on'],
      [7, '7', 'pulls back to it'],
    ],
  },
}

function kindOf(chord: ParsedChord): Kind {
  if (chord.quality === 'dominant7') return 'dominant'
  if (chord.quality === 'major' || chord.quality === 'major7') return 'major'
  if (chord.quality === 'minor' || chord.quality === 'minor7') return 'minor'
  return 'other'
}

/** Chords to try instead of `chord`; never the chord itself. */
export function substitutions(chord: ParsedChord, mood: Mood, key: MusicalKey): Substitution[] {
  const names = keySpelling(key)
  return IDEAS[kindOf(chord)][mood]
    .map(([step, suffix, reason]) => ({ name: `${names[(chord.root + step) % 12]}${suffix}`, reason }))
    .filter(({ name }) => name !== chord.name && parseChordName(name) != null)
}
