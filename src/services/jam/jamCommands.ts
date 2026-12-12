import { toRaw } from 'vue'
import Song, { type Chord } from '../../stores/song'
import { cloneData, editTransaction, executeCommand, type EditCommand } from '../editor/editCommands'
import { createMeasures, insertBars } from '../editor/measureStructureCommands'
import { initTrackPlayback, switchTrack } from '../editor/trackLoading'
import { adaptRangeToTrackRemove } from '../editor/rangeSelection'
import { requestFullRender } from '../editor/renderCommands'
import { resetScoreTracks } from '../../stores/scoreViewState'
import { audioGraph } from '../audio/audioGraph'
import { loadBuiltSong } from '../songImport'
import { loopBars } from '../sectionLoops'
import type { GpifSong } from '../import/songData'
import { progressionFromChordNames } from './chordProgression'
import { generateJam, type JamOptions } from './jamGenerator'
import { METERS, type Meter } from './jamStyles'

/**
 * What the Jam dialog does with a generated jam (audit Big win 39): open it as a new song, or
 * add its tracks to the current song as one undo step. Either way the progression is looped.
 */

/** Replaces the song with the jam (the caller asks about unsaved changes first). */
export function createJamSong(options: JamOptions): void {
  const { song, progressionBars } = generateJam(options)
  loadBuiltSong(song)
  loopBars(0, progressionBars - 1)
}

/** The song's time signature if every bar has the same one and the jam styles know it. */
export function songMeter(): Meter | null {
  const first = Song.measureMeta[0]
  if (first == null) return null
  const meter = `${first.numerator}/${first.denominator}`
  if (!(meter in METERS)) return null
  const same = Song.measureMeta.every(
    (meta) => meta.numerator === first.numerator && meta.denominator === first.denominator,
  )
  return same ? (meter as Meter) : null
}

/** Every chord shape the song knows, the shown track's first. */
export function songChordLibrary(): Map<string, Chord> {
  const library = new Map<string, Chord>()
  const maps = Song.chordsMap ?? []
  const order = [Song.currentTrackId, ...maps.keys()]
  for (const trackId of order) {
    for (const [name, chord] of toRaw(maps[trackId]) ?? new Map()) {
      if (!library.has(name)) library.set(name, toRaw(chord))
    }
  }
  return library
}

/** The song's chords (`beat.chord`) as progression text, from the track with the most of them. */
export function songChordProgression(): string {
  const perTrack = toRaw(Song.measures).map((bars) =>
    bars.map((voices) =>
      (voices ?? []).flatMap((beats) =>
        (beats ?? []).flatMap((beat) => (beat?.chord?.name ? [beat.chord.name] : [])),
      ),
    ),
  )
  const count = (bars: string[][]) => bars.reduce((sum, names) => sum + names.length, 0)
  const current = perTrack[Song.currentTrackId]
  const best =
    current != null && count(current) > 0
      ? current
      : perTrack.reduce<string[][] | null>(
          (most, bars) => (most == null || count(bars) > count(most) ? bars : most),
          null,
        )
  if (best == null) return ''
  // Two voices can name the same chord; keep each change once.
  const deduped = best.map((names) => names.filter((name, i) => i === 0 || names[i - 1] !== name))
  return progressionFromChordNames(deduped)
}

/** Channels for the new pitched tracks: unused ones, never the drum channel 9. */
function freeChannels(): number[] {
  const used = new Set(Song.tracks.flatMap((track) => [track.channel.index, track.primaryChannel]))
  const free = Array.from({ length: 16 }, (_, channel) => channel).filter(
    (channel) => channel !== 9 && !used.has(channel),
  )
  // More than 15 tracks: share channels (each track has its own bus and program anyway).
  return [...free, 0, 1, 2]
}

/**
 * Adds the jam's tracks to the song as one undo step, in the song's time signature and
 * tempo. A longer progression adds bars at the end; a shorter one repeats to the song's end.
 */
export function addJamTracks(options: Omit<JamOptions, 'meter' | 'tempo' | 'minBars' | 'ending'>): number {
  const meter = songMeter()
  if (meter == null)
    throw new Error(
      "This song changes time signature or uses one the jam styles don't play; create a new song instead.",
    )
  const [guitar, keys, bass] = freeChannels()
  const { song, progressionBars } = generateJam({
    ...options,
    meter,
    tempo: Song.bpm,
    minBars: Song.numMeasures,
    ending: false,
    library: options.library ?? songChordLibrary(),
    channels: { guitar, keys, bass },
  })
  const firstTrack = Song.tracks.length
  const extraBars = progressionBars - Song.numMeasures
  editTransaction('Add backing tracks', () => {
    if (extraBars > 0) insertBars(Song.numMeasures, extraBars)
    executeCommand(addTracksCommand(song, firstTrack))
  })
  loopBars(0, Math.min(progressionBars, options.bars.length) - 1)
  return song.tracks.length
}

function addTracksCommand(song: GpifSong, firstTrack: number): EditCommand {
  let first = firstTrack
  const count = song.tracks.length
  return {
    label: 'Add backing tracks',
    apply() {
      for (let i = 0; i < count; i += 1) {
        const trackId = first + i
        const added = cloneData(song.tracks[i])
        Song.tracks[trackId] = added
        Song.measures[trackId] = cloneData(song.measures[i])
        Song.chordsMap[trackId] = new Map(song.chords[i])
        Song.measureMoveHelper[trackId] = song.measures[i].map((voices) => voices.map(() => []))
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

/** Whether any track has a note (adding a band to an empty song makes little sense). */
export function songHasNotes(): boolean {
  return toRaw(Song.measures).some((bars) =>
    bars.some((voices) =>
      voices?.some((beats) => beats?.some((beat) => beat?.notes?.some((note) => note != null))),
    ),
  )
}
