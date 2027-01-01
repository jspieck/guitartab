import { toRaw } from 'vue'
import Song, { type Chord } from '../../stores/song'
import { songState } from '../../stores/songState'
import { chordNamesPerBar, hasChordLine } from '../../utils/chordLine'
import { editTransaction, executeCommand } from '../editor/editCommands'
import { insertBars } from '../editor/measureStructureCommands'
import { addTracksCommand, freeChannels } from '../trackInsertion'
import { loadBuiltSong } from '../songImport'
import { loopBars } from '../sectionLoops'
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

/** The song's chords as progression text: its chord line, else the track with the most names (`beat.chord`). */
export function songChordProgression(): string {
  const metas = toRaw(songState).measureMeta
  if (hasChordLine(metas)) return progressionFromChordNames(chordNamesPerBar(metas))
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
    executeCommand(addTracksCommand('Add backing tracks', song, firstTrack))
  })
  loopBars(0, Math.min(progressionBars, options.bars.length) - 1)
  return song.tracks.length
}

/** Whether any track has a note (adding a band to an empty song makes little sense). */
export function songHasNotes(): boolean {
  return toRaw(Song.measures).some((bars) =>
    bars.some((voices) =>
      voices?.some((beats) => beats?.some((beat) => beat?.notes?.some((note) => note != null))),
    ),
  )
}
