import Song, { type Beat, type Chord, type Track } from '../stores/song'
import { cloneData, type EditCommand } from './editor/editCommands'
import { createMeasures } from './editor/measureStructureCommands'
import { initTrackPlayback, playbackInstrumentFor, switchTrack } from './editor/trackLoading'
import { adaptRangeToTrackRemove } from './editor/rangeSelection'
import { requestFullRender } from './editor/renderCommands'
import { resetScoreTracks } from '../stores/scoreViewState'
import { selectionState } from '../stores/selectionState'
import { audioGraph } from './audio/audioGraph'

/**
 * Adding finished tracks to the song as one undo step: the jam's backing tracks (Big win 39)
 * and the easy version of a part (Big win 40). A lazy chunk of its own (`track-insertion`),
 * shared by both.
 */

export interface NewTracks {
  tracks: Track[]
  /** Per track: bars → voices → beats, as many bars as the song has. */
  measures: Beat[][][][]
  /** Per track: its chord library. */
  chords: Map<string, Chord>[]
}

/** Channels for new pitched tracks: unused ones, never the drum channel 9. */
export function freeChannels(): number[] {
  const used = new Set(Song.tracks.flatMap((track) => [track.channel.index, track.primaryChannel]))
  const free = Array.from({ length: 16 }, (_, channel) => channel).filter(
    (channel) => channel !== 9 && !used.has(channel),
  )
  // More than 15 tracks: share channels (each track has its own bus and program anyway).
  return [...free, 0, 1, 2]
}

/** Adds `parts` after the last track (`firstTrack` = the number of tracks now). */
export function addTracksCommand(label: string, parts: NewTracks, firstTrack: number): EditCommand {
  let first = firstTrack
  const count = parts.tracks.length
  return {
    label,
    apply() {
      const shown = Song.currentTrackId
      for (let i = 0; i < count; i += 1) {
        const trackId = first + i
        const added = cloneData(parts.tracks[i])
        // Spliced in, as `invert` splices them out: a redo must not replace a later track.
        Song.tracks.splice(trackId, 0, added)
        Song.measures.splice(trackId, 0, cloneData(parts.measures[i]))
        while (Song.chordsMap.length < trackId) Song.chordsMap.push(new Map())
        Song.chordsMap.splice(trackId, 0, new Map(parts.chords[i]))
        Song.playBackInstrument.splice(trackId, 0, playbackInstrumentFor(trackId))
        Song.measureMoveHelper.splice(
          trackId,
          0,
          parts.measures[i].map((voices) => voices.map(() => [])),
        )
        const channel = added.channel.index
        const mix = (Song.allChannels[channel] as (typeof Song.allChannels)[number] | undefined) ?? {
          volume: 127,
          balance: 63,
          chorus: 0,
          reverb: 0,
          phaser: 0,
          tremolo: 0,
        }
        Song.allChannels[channel] = { ...mix, cInstrument: added.program }
        for (let voice = 0; voice < Song.numVoices; voice += 1) createMeasures(trackId, voice)
        initTrackPlayback(trackId)
      }
      // The shown track moved behind the new ones.
      if (shown >= first) {
        selectionState.cursor.trackId = shown + count
        switchTrack(shown + count, Song.currentVoiceId, true)
      }
    },
    invert() {
      for (let trackId = first + count - 1; trackId >= first; trackId -= 1) adaptRangeToTrackRemove(trackId)
      Song.measures.splice(first, count)
      Song.tracks.splice(first, count)
      Song.playBackInstrument.splice(first, count)
      Song.chordsMap.splice(first, count)
      Song.measureMoveHelper.splice(first, count)
      resetScoreTracks()
      audioGraph.updateBusses(Song.playBackInstrument)
      if (Song.currentTrackId >= first) switchTrack(Math.max(0, first - 1), 0, true)
    },
    afterChange: requestFullRender,
    adaptToTrackRemove(trackId) {
      if (trackId >= first && trackId < first + count) return false
      if (trackId < first) first -= 1
      return true
    },
  }
}
