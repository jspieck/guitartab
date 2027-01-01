import { toRaw } from 'vue'
import Song, { type Beat } from '../../stores/song'
import { typedEventBus } from '../../utils/typedEventBus'
import Duration from '../../utils/duration'
import { drumName } from '../../utils/drumMap'
import { type HitStrength, readDrumGrid, type StepHits, writeDrumGrid } from '../../utils/drumGrid'
import { notifySongDataChanged } from '../appEvents'
import { isDrumTrack } from '../drumMixer'
import { fillMeasure } from './barFilling'
import { drumLineOf, playDrum } from './drumTracks'
import { recordBarEdit } from './editCommands'
import { requestDurationRender } from './renderCommands'

/** Editing bars of a drum track as steps: the step grid dialog and the groove library (lazy `drum-grid` chunk). */

interface BarPosition {
  trackId: number
  blockId: number
  voiceId: number
}

/** A bar of a drum track in the step grid (`utils/drumGrid.ts`). */
export function drumGridOf({ trackId, blockId, voiceId }: BarPosition, stepTicks: number) {
  const beats = Song.measures[trackId]?.[blockId]?.[voiceId] ?? []
  return readDrumGrid(beats, Duration.getDurationOfBar(Song.measureMeta[blockId]), stepTicks)
}

/**
 * Writes a bar from its steps. Call it inside `recordBarEdit`, with every drum already on a line
 * (`drumLineOf`): a new line changes the whole track.
 */
export function writeDrumBar(
  { trackId, blockId, voiceId }: BarPosition,
  hits: readonly StepHits[],
  stepTicks: number,
) {
  const map = toRaw(Song.tracks[trackId].drumMap) ?? []
  const bar = Song.measures[trackId][blockId][voiceId]
  const barTicks = Duration.getDurationOfBar(Song.measureMeta[blockId])
  const beats = writeDrumGrid(bar, hits, { barTicks, stepTicks }, (drum) => map.indexOf(drum), {
    beat: () => Song.defaultMeasure(),
    note: () => Song.defaultNote(),
  })
  bar.splice(0, bar.length, ...beats)
  fillMeasure(trackId, blockId, voiceId)
  requestDurationRender(trackId, blockId, voiceId)
}

export interface GridCell {
  blockId: number
  step: number
  midi: number
}

/**
 * Sets cells of the step grid (a click, or everything a drag painted): their bars are written
 * again from their grids with those hits on, as hard as `strength`, or off (null). One undo step;
 * the cursor goes to the last cell. False when nothing changed or on other tracks.
 */
export function setDrumGridCells(
  { trackId, voiceId }: { trackId: number; voiceId: number },
  stepTicks: number,
  cells: readonly GridCell[],
  strength: HitStrength | null,
): boolean {
  const last = cells[cells.length - 1]
  const blockIds = [...new Set(cells.map((cell) => cell.blockId))]
  if (last == null || !isDrumTrack(trackId)) return false
  if (blockIds.some((blockId) => Song.measures[trackId]?.[blockId]?.[voiceId] == null)) return false
  const drums = [...new Set(cells.map((cell) => cell.midi))]
  const label = `Step grid: ${drums.length === 1 ? drumName(drums[0]) : 'several drums'}`
  const command = recordBarEdit(label, { trackId, blockIds }, () => {
    for (const midi of drums) drumLineOf(trackId, midi)
    let changed = false
    for (const blockId of blockIds) {
      const position = { trackId, blockId, voiceId }
      const { hits } = drumGridOf(position, stepTicks)
      let barChanged = false
      for (const { step, midi } of cells.filter((cell) => cell.blockId === blockId)) {
        if (hits[step] == null || (hits[step].get(midi) ?? null) === strength) continue
        if (strength != null) hits[step].set(midi, strength)
        else hits[step].delete(midi)
        barChanged = true
      }
      if (barChanged) writeDrumBar(position, hits, stepTicks)
      changed ||= barChanged
    }
    return changed
  })
  if (command == null) return false
  const { blockId, step, midi } = last
  const beatId = beatStartingAt(Song.measures[trackId][blockId][voiceId], step * stepTicks)
  const string = drumLineOf(trackId, midi)
  typedEventBus.emit('navigation.setClickedPos', { trackId, blockId, voiceId, beatId, string })
  if (strength != null) playDrum(trackId, voiceId, midi)
  notifySongDataChanged()
  return true
}

function beatStartingAt(beats: readonly Beat[], ticks: number): number {
  let at = 0
  for (let beatId = 0; beatId < beats.length; beatId += 1) {
    if (at >= ticks - 1e-6) return beatId
    at += Duration.getDurationOfNote(beats[beatId], false)
  }
  return Math.max(0, beats.length - 1)
}
