import { isNotePlaceable, setTuplet, changeBeatDuration } from './durationEditing'
import { deleteNote } from './noteCommands'
import { padBarWithRests } from './barFilling'
import { redrawTrack } from './layoutInvalidation'
import { selectionState } from '../../stores/selectionState'
import fastdom from '../../utils/frameTasks'
import Duration from '../../utils/duration'
import Song from '../../stores/song'
import { recordBarEdit } from './editCommands'
import { classicalNotation } from '../notation/classicalNotationAdapter'
import type { Beat } from '../../types/tab'
import { requestBlocksRender, requestDurationRender } from './renderCommands'
import { noteLengthOf } from '../../utils/durationUtils'
import type { Dots } from '../../utils/durationReplacer'
import editorCore from './editorCore'

export function toggleBeatDotModifier(
  beat: Beat,
  trackId: number,
  blockId: number,
  voiceId: number,
  beatId: number,
  string: number,
  previousDuration: number,
  id: 'dotted' | 'doubleDotted',
): boolean {
  if (id === 'dotted') {
    if (beat.dotted) {
      beat.dotted = false
    } else if (
      isNotePlaceable(trackId, blockId, voiceId, beatId, string, previousDuration * 1.5, previousDuration)
    ) {
      beat.dotted = true
    } else {
      return false
    }

    if (beat.doubleDotted) {
      beat.doubleDotted = false
    }

    return true
  }

  if (beat.doubleDotted) {
    beat.doubleDotted = false
  } else if (
    isNotePlaceable(trackId, blockId, voiceId, beatId, string, previousDuration * 1.75, previousDuration)
  ) {
    beat.doubleDotted = true
  } else {
    return false
  }

  if (beat.dotted) {
    beat.dotted = false
  }

  return true
}

export function handleTupletSpecialSelect(
  trackId: number,
  blockId: number,
  voiceId: number,
  beatId: number,
  tupleSel: number,
): boolean {
  // setTuplet returns false when refused and nothing on success.
  if (setTuplet(trackId, blockId, voiceId, beatId, tupleSel) === false) {
    return false
  }
  // A removed tuplet that replaced no single note value (dotted ones) leaves a gap.
  padBarWithRests(trackId, blockId, voiceId)
  requestDurationRender(trackId, blockId, voiceId)
  redrawTrack(trackId, voiceId)
  return true
}

export function finalizeSpecialDurationChange(
  beat: Beat,
  trackId: number,
  blockId: number,
  voiceId: number,
  beatId: number,
  string: number,
  previousDuration: number,
  previousDots?: Dots,
): boolean {
  const newDuration = Duration.getDurationOfNote(beat, true)
  if (previousDuration !== newDuration) {
    const { applied, rescale: rescaleNecessary } = changeBeatDuration(
      trackId,
      blockId,
      voiceId,
      beatId,
      string,
      newDuration,
      previousDuration,
      beat.duration,
      previousDots,
    )
    // Refused (no rests right after the beat): the caller rolls the dot back.
    if (!applied) return false
    requestDurationRender(trackId, blockId, voiceId)
    classicalNotation.updateVexFlowBlock(trackId, voiceId, blockId)

    if (rescaleNecessary) {
      redrawTrack(trackId, voiceId)
    }
  }
  return true
}

export function setNotesTied(
  trackId: number,
  voiceId: number,
  blockIdBegin: number,
  blockIdEnd: number,
  beatIdStart: number,
  beatIdEnd: number,
  string: number,
  fret: number,
  shouldBeTied: boolean,
  noteTiedTo: { blockId: number; beatId: number },
): void {
  for (let blockId = blockIdBegin; blockId <= blockIdEnd; blockId += 1) {
    const firstBeatId = blockId === blockIdBegin ? beatIdStart : 0
    const lastBeatId =
      blockId === blockIdEnd ? beatIdEnd : Song.measures[trackId][blockId][voiceId].length - 1
    for (let beatId = firstBeatId; beatId <= lastBeatId; beatId += 1) {
      const beat = Song.getBeat({ trackId, blockId, voiceId, beatId })
      const selectedNote = beat.notes[string]
      const noteTiedToCopy = { ...noteTiedTo }
      if (selectedNote == null) {
        beat.notes[string] = {
          ...Song.defaultNote(),
          fret,
          tied: true,
          tiedTo: noteTiedToCopy,
        }
        beat.duration = noteLengthOf(beat.duration)
      } else {
        selectedNote.tied = shouldBeTied
        selectedNote.tiedTo = noteTiedToCopy
        if (shouldBeTied === false) {
          deleteNote(trackId, blockId, voiceId, beatId, string)
          return
        }
        selectedNote.fret = fret
      }
    }
  }
}

export function processTiedButtonPress(
  trackId: number,
  blockId: number,
  voiceId: number,
  beatId: number,
  string: number,
  tiedTarget: { blockId: number; beatId: number },
  noteTiedTo: { blockId: number; beatId: number },
): void {
  const beat = Song.getBeat({ trackId, blockId, voiceId, beatId })
  let shouldBeTied = false
  if (beat.notes[string] == null || beat.notes[string]!.tied == null || beat.notes[string]!.tied === false) {
    shouldBeTied = true
  }
  const tiedToNote = Song.getBeat({
    trackId,
    blockId: tiedTarget.blockId,
    voiceId,
    beatId: tiedTarget.beatId,
  }).notes[string]
  if (tiedToNote != null) {
    tiedToNote.tieBegin = shouldBeTied
    const { fret } = tiedToNote
    setNotesTied(
      trackId,
      voiceId,
      tiedTarget.blockId,
      blockId,
      tiedTarget.beatId + 1,
      beatId,
      string,
      fret,
      shouldBeTied,
      noteTiedTo,
    )
  }

  const blocks = []
  for (let bId = tiedTarget.blockId; bId <= blockId; bId += 1) {
    blocks.push(bId)
  }
  requestBlocksRender(trackId, blocks, voiceId)
}

export function processSpecialSelect(
  trackId: number,
  blockId: number,
  voiceId: number,
  beatId: number,
  string: number,
  tupleSel: number,
  id: string,
  noteTiedTo: { blockId: number; beatId: number } | null,
): void {
  fastdom.mutate(() => {
    const beat = Song.findBeat({ trackId, blockId, voiceId, beatId })
    if (beat == null) {
      return
    }
    const blockIds = [blockId]
    for (let tiedBlock = noteTiedTo?.blockId ?? blockId; tiedBlock < blockId; tiedBlock += 1) {
      blockIds.push(tiedBlock)
    }
    recordBarEdit(SPECIAL_LABELS[id] ?? 'Note length', { trackId, blockIds }, () => {
      const previousDuration = Duration.getDurationOfNote(beat, true)
      if (id === 'tuplet') {
        return handleTupletSpecialSelect(trackId, blockId, voiceId, beatId, tupleSel)
      }

      if (id === 'tied' && noteTiedTo != null) {
        processTiedButtonPress(trackId, blockId, voiceId, beatId, string, noteTiedTo, noteTiedTo)
        return true
      }

      if (id !== 'dotted' && id !== 'doubleDotted') {
        return false
      }

      const previousDots = { dotted: beat.dotted, doubleDotted: beat.doubleDotted }
      if (!toggleBeatDotModifier(beat, trackId, blockId, voiceId, beatId, string, previousDuration, id)) {
        return false
      }
      // false rolls back the dot when the bar has no room for it (it used to stay, overfilling the bar).
      return finalizeSpecialDurationChange(
        beat,
        trackId,
        blockId,
        voiceId,
        beatId,
        string,
        previousDuration,
        previousDots,
      )
    })
  })
}

const SPECIAL_LABELS: Record<string, string> = {
  tuplet: 'Tuplet',
  tied: 'Tie',
  dotted: 'Dot',
  doubleDotted: 'Double dot',
}

/** The note a tie at the cursor connects to: its own target, or the previous note on the string. */
export function tieTargetAtCursor(): { blockId: number; beatId: number } | null {
  const { trackId, blockId, voiceId, beatId, string } = selectionState.cursor
  return editorCore.tieTarget(trackId, blockId, voiceId, beatId, string)
}

export function noteLengthSpecialSelect(
  id: string,
  selectedTuplet: number,
  noteTiedTo: { blockId: number; beatId: number } | null,
): boolean {
  const { trackId, blockId, voiceId, beatId, string } = selectionState.cursor
  processSpecialSelect(trackId, blockId, voiceId, beatId, string, selectedTuplet, id, noteTiedTo)
  return true
}
