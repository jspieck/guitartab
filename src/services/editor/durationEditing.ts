import Song, { type Beat } from '../../stores/song'
import { EPSILON } from '../../stores/settingsState'
import type { Dots } from '../../utils/durationReplacer'
import { tupletState } from '../../stores/tupletState'
import { selectionState } from '../../stores/selectionState'
import { noteInputState } from '../../stores/noteInputState'
import { showNotification } from '../../stores/notificationState'
import type { BeatDuration } from '../../types/tab'
import Duration from '../../utils/duration'
import { isRestDuration, noteLengthOf, restOf } from '../../utils/durationUtils'
import { changeBeatDurationViaReplacer } from './durationReplacerAdapter'
import { barWidthChangesRows } from './measureLayoutEngine'
import { tupletOnlyRests } from './noteCommands'
import { redrawTrack } from './layoutInvalidation'
import type { TabDurationHost } from './durationCommands'

/**
 * Changing note lengths and tuplets inside a bar. Plain beats go through the
 * DurationReplacer; tuplets keep their own rules here.
 */

/** Whether a beat can grow from `previousDuration` to `newDuration` ticks (shows a message when not). */
export function isNotePlaceable(
  trackId: number,
  blockId: number,
  voiceId: number,
  beatId: number,
  string: number,
  newDuration: number,
  previousDuration: number,
) {
  const blockObj = Song.measures[trackId][blockId][voiceId]

  if (newDuration > previousDuration) {
    if (blockObj[beatId].tuplet == null) {
      const diff = newDuration - previousDuration
      let reachedSpace = 0
      for (let p = beatId + 1; p < blockObj.length; p += 1) {
        // check for rests that can be deleted
        if (blockObj[p].tuplet == null) {
          if (blockObj[p].duration.length > 1) {
            reachedSpace += Duration.getDurationOfNote(blockObj[p], false)
          }
        } else {
          const tupRe = tupletOnlyRests(p, blockObj)
          if (tupRe.onlyRests) {
            reachedSpace += Duration.getDurationOfType(
              tupletState.groups[blockObj[p].tupletId].originalDuration,
            )
          }
          p = tupRe.lastIndex
        }

        if (reachedSpace >= diff) {
          const currentDiff = reachedSpace - diff
          if (!(currentDiff < 1 || (currentDiff - Math.floor(currentDiff) === 0.25 && currentDiff < 3.25))) {
            break
          }
        }
      }
      const currentDiff = reachedSpace - diff
      if (
        reachedSpace < diff ||
        (currentDiff > 0 && currentDiff < 1) ||
        (currentDiff - Math.floor(currentDiff) === 0.25 && currentDiff < 3.25)
      ) {
        showNotification('Not enough space in the bar.', 'error')
        return false
      }
    } else if (planTupletGrowth(blockObj, beatId, newDuration - previousDuration) == null) {
      showNotification('Not enough space in the bar.', 'error')
      return false
    }
  }
  return true
}

/** Turns a beat into a tuplet of `tupletSelection`, or a tuplet beat back into a plain one. */
export function setTuplet(
  trackId: number,
  blockId: number,
  voiceId: number,
  beatIdIn: number,
  tupletSelection: number,
) {
  let beatId = beatIdIn
  const block = Song.measures[trackId][blockId][voiceId]
  const beat = block[beatId]

  if (beat.tuplet == null || beat.tuplet === 0) {
    // Try to place the tuplet
    const currentDuration = Duration.getDurationOfNote(beat, true)

    if (beat.dotted || beat.doubleDotted || currentDuration <= 1) {
      showNotification('Tuplets of dotted notes or 128ths are not possible yet.', 'error')
      return false
    }
    // set note to new length
    beat.tuplet = tupletSelection

    // fill in the new tuplet rests after the first tuplet note
    const thisTupletId = tupletState.nextId
    const subFactor = Duration.tupletToNumOfSubstitutedNotes(tupletSelection)
    // we place a tuplet with half length
    let newDuration: BeatDuration = Duration.typeToString(currentDuration / subFactor)
    // set own note to new length
    const oldDuration = beat.duration
    if (isRestDuration(oldDuration)) {
      beat.duration = restOf(newDuration)
    } else {
      beat.duration = newDuration
    }
    beat.tupletId = thisTupletId

    tupletState.groups[thisTupletId] = { originalDuration: oldDuration }

    // check if notes must be tied
    const notes = []
    for (let k = 0; k < Song.tracks[trackId].numStrings; k += 1) {
      if (beat.notes[k] != null) {
        // a tied note has the fret of the note it continues
        if (beat.notes[k]!.tieBegin || beat.notes[k]!.tied) {
          notes[k] = { ...Song.defaultNote(), fret: beat.notes[k]!.fret, tied: true }
        }
      }
    }

    if (notes.length === 0) {
      newDuration = restOf(newDuration)
    }

    for (let j = 1; j < tupletSelection; j += 1) {
      const notesObj = JSON.parse(JSON.stringify(notes))
      block.splice(beatId + j, 0, {
        ...Song.defaultMeasure(),
        ...{
          duration: newDuration,
          notes: notesObj,
          tuplet: tupletSelection,
          tupletId: thisTupletId,
        },
      })
    }
    tupletState.nextId += 1
  } else {
    // only keep selected note and delete rest
    const nextBeat = Song.getBeat({ trackId, blockId, voiceId, beatId })
    const tupletIdToSearchFor = nextBeat.tupletId
    nextBeat.duration = tupletState.groups[nextBeat.tupletId]?.originalDuration || nextBeat.duration
    // dont keep dot if tuplet is eliminated
    nextBeat.dotted = false
    nextBeat.doubleDotted = false
    // No tuplet = null, as in a new beat. (It was -1, which Duration counts as an unknown
    // tuplet of negative length.)
    nextBeat.tuplet = null
    nextBeat.tupletId = 0

    // TODO fix Mark of false position
    // delete all beats with same tupletId
    for (let i = 0; i < Song.measures[trackId][blockId][voiceId].length; i += 1) {
      const beatIn = Song.getBeat({ trackId, blockId, voiceId, beatId: i })
      if (i !== beatId && beatIn.tuplet != null && beatIn.tupletId === tupletIdToSearchFor) {
        Song.measures[trackId][blockId][voiceId].splice(i, 1)
        if (i < beatId) {
          beatId -= 1
        }
        i -= 1
      }
    }
    selectionState.cursor.beatId = beatId
  }
  // New notes take the length of the beat the cursor lands on.
  noteInputState.noteLength = noteLengthOf(Song.getBeat({ trackId, blockId, voiceId, beatId }).duration)
  return true
}

type RestValue = Pick<Beat, 'duration' | 'dotted' | 'doubleDotted'>

/** Every note value up to a quarter, longest first, with and without dots. */
const SHORT_VALUES: { value: RestValue; ticks: number }[] = (['q', 'e', 's', 't', 'z', 'o'] as const)
  .flatMap((code) =>
    [
      { dotted: false, doubleDotted: false },
      { dotted: true, doubleDotted: false },
      { dotted: false, doubleDotted: true },
    ].map((dots) => {
      const value: RestValue = { duration: restOf(code), ...dots }
      return { value, ticks: Duration.getDurationOfNote({ ...value, tuplet: null }, true) }
    }),
  )
  .sort((left, right) => right.ticks - left.ticks)

/**
 * Rests that add up to exactly `ticks` (plain ones first, then the fewest for a remainder that
 * needs dots), or null when no note values do (a quarter of a tick, left by dots on 64ths).
 */
function restsFor(ticks: number): RestValue[] | null {
  const rests: RestValue[] = []
  let left = ticks
  while (left >= Duration.getDurationOfType('e') || (left > EPSILON && isPlainSum(left))) {
    const longest = Duration.greatestNoteValueIn(left)
    rests.push({ duration: restOf(Duration.typeToString(longest)), dotted: false, doubleDotted: false })
    left -= longest
  }
  for (let count = 0; count <= 3; count += 1) {
    const rest = exactly(left, count)
    if (rest != null) return [...rests, ...rest]
  }
  return null
}

/** Plain values add up to it: a multiple of a 128th. */
const isPlainSum = (ticks: number) => Math.abs(ticks * 2 - Math.round(ticks * 2)) < EPSILON

/** `count` short values that make exactly `ticks`. */
function exactly(ticks: number, count: number): RestValue[] | null {
  if (count === 0) return Math.abs(ticks) < EPSILON ? [] : null
  for (const { value, ticks: length } of SHORT_VALUES) {
    const others = length <= ticks + EPSILON ? exactly(ticks - length, count - 1) : null
    if (others != null) return [value, ...others]
  }
  return null
}

/**
 * The rests of its group a tuplet beat takes to grow by `ticks` (the notes between them move
 * right), and what goes back as shorter rests after the last one. Null without enough of them.
 */
function planTupletGrowth(
  bar: readonly Beat[],
  beatId: number,
  ticks: number,
): { taken: number[]; givenBack: RestValue[] } | null {
  const { tupletId } = bar[beatId]
  const taken: number[] = []
  let reached = 0
  for (let i = beatId + 1; i < bar.length; i += 1) {
    if (bar[i].tuplet == null || bar[i].tupletId !== tupletId) break
    if (!isRestDuration(bar[i].duration)) continue
    taken.push(i)
    reached += Duration.getDurationOfNote(bar[i], true)
    const givenBack = reached >= ticks - EPSILON ? restsFor(reached - ticks) : null
    if (givenBack != null) return { taken, givenBack }
  }
  return null
}

function tupletRests(like: Beat, rests: readonly RestValue[]): Beat[] {
  const { tuplet, tupletId } = like
  return rests.map((rest) => ({ ...Song.defaultMeasure(), ...rest, notes: [], tuplet, tupletId }))
}

/**
 * Makes a tuplet beat `ticks` longer (or shorter, below 0), its group keeping its length. False
 * (nothing changed) when the group's rests don't allow it.
 */
function resizeInTuplet(bar: Beat[], beatId: number, ticks: number): boolean {
  if (ticks <= 0) {
    const rests = restsFor(-ticks)
    if (rests == null) return false
    bar.splice(beatId + 1, 0, ...tupletRests(bar[beatId], rests))
    return true
  }
  const plan = planTupletGrowth(bar, beatId, ticks)
  if (plan == null) return false
  const last = plan.taken[plan.taken.length - 1]
  bar.splice(last + 1, 0, ...tupletRests(bar[beatId], plan.givenBack))
  for (const i of plan.taken.reverse()) bar.splice(i, 1)
  return true
}

function notEnoughSpace(): { applied: false; rescale: false } {
  showNotification('Not enough space in the bar.', 'error')
  return { applied: false, rescale: false }
}

/**
 * Changes a beat's length and refits the bar. `applied: false` (not enough room) means
 * nothing changed; `rescale` says whether the bar's width may have changed.
 */
export function changeBeatDuration(
  trackId: number,
  blockId: number,
  voiceId: number,
  beatId: number,
  string: number,
  newDuration: number,
  previousDuration: number,
  noteLength: BeatDuration,
  previousDots?: Dots,
): { applied: boolean; rescale: boolean } {
  const blockObj = Song.measures[trackId][blockId][voiceId]
  const isTuplet = blockObj[beatId].tuplet != null

  if (!isTuplet) {
    // Delegate to DurationReplacer for clean, tested logic
    const numStrings = Song.tracks[trackId].numStrings
    const result = changeBeatDurationViaReplacer(
      trackId,
      blockId,
      voiceId,
      beatId,
      numStrings,
      noteLength,
      previousDots,
    )
    if (!result.success) return notEnoughSpace()
    return { applied: true, rescale: result.rescaleNeeded }
  }

  if (!resizeInTuplet(blockObj, beatId, newDuration - previousDuration)) return notEnoughSpace()
  blockObj[beatId].duration = noteLength
  // The group has other beats now, which may need another width.
  const rescaleNecessary = newDuration !== previousDuration
  // set to rest if no note is set
  let isRest = true
  for (let i = 0; i < Song.tracks[trackId].numStrings; i += 1) {
    if (blockObj[beatId].notes[i] != null) {
      isRest = false
      break
    }
  }
  if (isRest && blockObj[beatId].duration.length < 2) {
    blockObj[beatId].duration += 'r'
  }
  return { applied: true, rescale: rescaleNecessary }
}

/** What `changeNoteDuration` (durationCommands.ts) works with. */
export const tabDurationHost: TabDurationHost = {
  isNotePlaceable,
  changeBeatDuration,
  trackRerenderNecessary: barWidthChangesRows,
  drawTrack: (trackId, voiceId, _forceScale, callback) => redrawTrack(trackId, voiceId, callback),
}
