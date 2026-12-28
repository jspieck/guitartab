import type { BeatDuration } from '../types/tab'

/**
 * Tuplet bookkeeping: each tuplet group has an id (`beat.tupletId`) and the
 * plain length it replaces (a triplet of eighths replaces a quarter), which
 * duration changes, removing the tuplet and classical notation need.
 */
export const tupletState = {
  /** The replaced length per tuplet id. Entries stay when a tuplet is removed: undo brings it back. */
  groups: [] as { originalDuration: BeatDuration | '' }[],
  /**
   * Id for the next tuplet, created by the user or found while filling bars. One counter for
   * both: two used to hand out the same id, and removing one tuplet then hit the other.
   */
  nextId: 0,
  /** Numbering while bars are filled (`fillBeat`): the current group's id, beats left in it. */
  fillId: 0,
  fillRemaining: 0,
}
