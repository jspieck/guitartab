import Song, { type Beat } from '../../stores/song'
import { typedEventBus } from '../../utils/typedEventBus'
import Duration from '../../utils/duration'
import { drumName } from '../../utils/drumMap'
import { readDrumGrid, writeDrumGrid } from '../../utils/drumGrid'
import { notifySongDataChanged } from '../appEvents'
import { isDrumTrack } from '../drumMixer'
import { fillMeasure } from './barFilling'
import { drumLineOf, playDrum } from './drumTracks'
import { recordBarEdit } from './editCommands'
import { requestDurationRender } from './renderCommands'

/** Editing a bar of a drum track in the step grid. Only its dialog needs it: the lazy `drum-grid` chunk. */

/** A bar of a drum track in the step grid (`utils/drumGrid.ts`). */
export function drumGridOf(
  position: { trackId: number; blockId: number; voiceId: number },
  stepTicks: number,
) {
  const { trackId, blockId, voiceId } = position
  const beats = Song.measures[trackId]?.[blockId]?.[voiceId] ?? []
  return readDrumGrid(beats, Duration.getDurationOfBar(Song.measureMeta[blockId]), stepTicks)
}

/**
 * Sets one cell of the step grid: the bar is written again from its grid with that hit on
 * or off (one undo step); the cursor goes to the cell. False on other tracks.
 */
export function setDrumGridCell(
  position: { trackId: number; blockId: number; voiceId: number },
  stepTicks: number,
  step: number,
  midi: number,
  on: boolean,
): boolean {
  const { trackId, blockId, voiceId } = position
  if (!isDrumTrack(trackId) || Song.measures[trackId]?.[blockId]?.[voiceId] == null) return false
  let beatId = 0
  let line = 0
  const command = recordBarEdit(`Step grid: ${drumName(midi)}`, { trackId, blockIds: [blockId] }, () => {
    line = drumLineOf(trackId, midi)
    const grid = drumGridOf(position, stepTicks)
    if (grid.hits[step] == null) return false
    if (on) grid.hits[step].add(midi)
    else grid.hits[step].delete(midi)
    const map = Song.tracks[trackId].drumMap ?? []
    const bar = Song.measures[trackId][blockId][voiceId]
    const barTicks = Duration.getDurationOfBar(Song.measureMeta[blockId])
    const beats = writeDrumGrid(bar, grid.hits, { barTicks, stepTicks }, (drum) => map.indexOf(drum), {
      beat: () => Song.defaultMeasure(),
      note: () => Song.defaultNote(),
    })
    bar.splice(0, bar.length, ...beats)
    fillMeasure(trackId, blockId, voiceId)
    requestDurationRender(trackId, blockId, voiceId)
    beatId = beatStartingAt(bar, step * stepTicks)
  })
  if (command == null) return false
  typedEventBus.emit('navigation.setClickedPos', { trackId, blockId, voiceId, beatId, string: line })
  if (on) playDrum(trackId, voiceId, midi)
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
