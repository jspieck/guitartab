/**
 * DurationReplacerAdapter — Bridges DurationReplacer (pure logic) with the
 * Song/Beat data model.
 *
 * Converts between `Beat[]` (the Song's internal representation) and the
 * lightweight `DurationBeat[]` interface that DurationReplacer operates on.
 */

import type { BeatDuration } from '../../types/tab'
import { restOf } from '../../utils/durationUtils'
import Song, { type Beat } from '../../stores/song'
import { DurationReplacer, type Beat as DurationBeat, type Dots } from '../../utils/durationReplacer'

export function measureToBeats(measures: Beat[], numStrings: number): DurationBeat[] {
  return measures.map((m) => ({
    duration: m.duration,
    dotted: m.dotted,
    doubleDotted: m.doubleDotted,
    tuplet: m.tuplet,
    tupletId: m.tupletId,
    hasNotes: hasAnyNote(m, numStrings),
  }))
}

function hasAnyNote(measure: Beat, numStrings: number): boolean {
  if (!measure.notes) return false
  for (let i = 0; i < numStrings; i++) {
    if (measure.notes[i] != null) return true
  }
  return false
}

/**
 * Apply a DurationBeat[] result back onto the existing Beat[] in Song.measures.
 *
 * - Beats that existed before keep their full Beat data (effects, notes, etc.)
 * - New rest beats get Song.defaultMeasure() with the correct duration/dot/tuplet fields
 * - Removed beats are spliced out
 */
export function applyBeatsToMeasures(
  trackId: number,
  blockId: number,
  voiceId: number,
  originalMeasures: Beat[],
  newBeats: DurationBeat[],
  changedBeatIndex: number,
  newDurationCode: BeatDuration,
): void {
  const blockObj = Song.measures[trackId][blockId][voiceId]

  // 1. Update the changed beat's duration
  blockObj[changedBeatIndex].duration = newDurationCode
  blockObj[changedBeatIndex].dotted = newBeats[changedBeatIndex].dotted
  blockObj[changedBeatIndex].doubleDotted = newBeats[changedBeatIndex].doubleDotted

  // Ensure rest status
  if (!newBeats[changedBeatIndex].hasNotes && !DurationReplacer.isRest(blockObj[changedBeatIndex].duration)) {
    blockObj[changedBeatIndex].duration = restOf(blockObj[changedBeatIndex].duration)
  }

  // 2. Figure out what changed after the target beat
  const oldAfter = originalMeasures.slice(changedBeatIndex + 1)
  const newAfter = newBeats.slice(changedBeatIndex + 1)

  // Remove everything after the changed beat
  blockObj.splice(changedBeatIndex + 1, oldAfter.length)

  // Re-insert: for each new beat, either reuse the original Beat or create a new rest
  let origIdx = 0
  for (const beat of newAfter) {
    // Try to match this beat to an original measure
    const matchedOriginal = findMatchingOriginal(oldAfter, origIdx, beat)

    if (matchedOriginal !== null) {
      blockObj.push(oldAfter[matchedOriginal])
      origIdx = matchedOriginal + 1
    } else {
      // New rest beat — create a fresh Beat
      const newMeasure = {
        ...Song.defaultMeasure(),
        duration: beat.duration,
        dotted: beat.dotted,
        doubleDotted: beat.doubleDotted,
        tuplet: beat.tuplet,
        tupletId: beat.tupletId,
        notes: [],
      }
      blockObj.push(newMeasure)
    }
  }
}

function findMatchingOriginal(originals: Beat[], startFrom: number, beat: DurationBeat): number | null {
  for (let i = startFrom; i < originals.length; i++) {
    const m = originals[i]
    // The tuplet too: a new plain rest matched to a triplet rest of the same code split the
    // triplet after it (found by tests/editSequences.property.test.ts).
    if (
      m.duration === beat.duration &&
      m.dotted === beat.dotted &&
      m.doubleDotted === beat.doubleDotted &&
      (m.tuplet ?? null) === (beat.tuplet ?? null) &&
      (m.tuplet == null || m.tupletId === beat.tupletId)
    ) {
      return i
    }
  }
  return null
}

/**
 * High-level function that replaces `changeBeatDuration` logic for
 * non-tuplet beats (used by `changeBeatDuration` in durationEditing.ts) instead of the original
 * inline implementation.
 */
export function changeBeatDurationViaReplacer(
  trackId: number,
  blockId: number,
  voiceId: number,
  beatId: number,
  numStrings: number,
  newDurationCode: BeatDuration,
  previousDots?: Dots,
): { success: boolean; rescaleNeeded: boolean } {
  const blockObj = Song.measures[trackId][blockId][voiceId]
  const originalSnapshot = blockObj.map((m) => ({ ...m }))
  const beats = measureToBeats(blockObj, numStrings)
  // A dot change: the beat already carries its new dots; measure the old length from the old ones.
  const dots = previousDots
    ? { dotted: blockObj[beatId].dotted, doubleDotted: blockObj[beatId].doubleDotted }
    : undefined
  if (previousDots) Object.assign(beats[beatId], previousDots)

  const result = DurationReplacer.changeDuration(beats, beatId, newDurationCode, dots)

  if (!result.success) {
    return { success: false, rescaleNeeded: false }
  }

  applyBeatsToMeasures(trackId, blockId, voiceId, originalSnapshot, result.beats, beatId, newDurationCode)

  return { success: true, rescaleNeeded: result.rescaleNeeded }
}
