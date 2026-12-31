import { toRaw } from 'vue'
import type { ExportFormat } from '../utils/exportFormats'
import Song from '../stores/song'
import { currentSongAsGp5 } from './gp5Export'
import { serializeSongToGtBytes } from '../utils/gtSerialization'
import { currentPracticeMemory } from './practiceMemory'
import { buildMusicXml, musicXmlFileName } from './musicXmlExport'
import { buildGpif } from './gpifExport'
import { buildGpFile, buildGpxFile } from './gpxWriter'
import { markSongSaved } from './songAutosave'
import { saveFile, songFileBase, type SaveResult } from './saveFile'
import { showUserError } from './userNotifications'
import { trackProgram } from '../utils/trackProgram'
import { buildMidiFile, midiFileName } from './midiExport'

// Download formats offered in the toolbar (utils/exportFormats.ts). Loaded on demand, so none
// of this is in the startup bundle.
export type { ExportFormat }

function songSource() {
  const channels = toRaw(Song.allChannels)
  return {
    description: toRaw(Song.songDescription),
    // The exporters read `track.program`; Guitar Pro 3–5 tracks keep theirs on the channel.
    tracks: toRaw(Song.tracks).map((track) => ({ ...track, program: trackProgram(track, channels) })),
    measureMeta: toRaw(Song.measureMeta),
    measures: toRaw(Song.measures),
  }
}

/** The current song as a Guitar Pro 6 .gpx file. */
export function songAsGpx(): Uint8Array {
  return buildGpxFile(buildGpif(songSource()))
}

/** The current song as a Guitar Pro 7/8 .gp file. */
export function songAsGp(): Uint8Array {
  return buildGpFile(buildGpif(songSource()))
}

/** The current song as a Standard MIDI File; `unrollRepeats` plays repeats and jumps out. */
export function songAsMidi(unrollRepeats: boolean): Uint8Array {
  const mixer = toRaw(Song.playBackInstrument)
  return buildMidiFile(
    { ...songSource(), title: Song.songDescription.title, mixer: Song.tracks.map((_, i) => mixer[i]) },
    { unrollRepeats },
  )
}

/** The current song as MusicXML text. */
export function songAsMusicXml(): string {
  return buildMusicXml(songSource())
}

async function saveAs(format: ExportFormat): Promise<SaveResult> {
  if (format === 'gt')
    return saveFile(
      serializeSongToGtBytes(currentPracticeMemory()),
      `${songFileBase()}.gt`,
      'application/octet-stream',
    )
  if (format === 'gp5')
    return saveFile(currentSongAsGp5(), `${songFileBase()}.gp5`, 'application/octet-stream')
  if (format === 'midi' || format === 'midi-bars')
    return saveFile(songAsMidi(format === 'midi'), midiFileName(Song.songDescription.title), 'audio/midi')
  if (format === 'gp') return saveFile(songAsGp(), `${songFileBase()}.gp`, 'application/octet-stream')
  if (format === 'gpx') return saveFile(songAsGpx(), `${songFileBase()}.gpx`, 'application/octet-stream')
  if (format === 'chordpro') {
    // From the song sheet code (lazy chord-sheet chunk).
    const sheet = await import('./chordSheet/chordSheetCommands')
    return sheet.downloadSongAsChordPro()
  }
  return saveFile(
    songAsMusicXml(),
    musicXmlFileName(Song.songDescription.title),
    'application/vnd.recordare.musicxml+xml',
  )
}

/** Saves the song as a file: the share sheet on phones, a download elsewhere (`saveFile`). */
export async function exportSong(format: ExportFormat): Promise<void> {
  try {
    const result = await saveAs(format)
    // Closing the share sheet without choosing saves nothing.
    if (format === 'gt' && result !== 'cancelled') markSongSaved()
  } catch (error) {
    console.error('Export failed', error)
    showUserError('Could not export the song.')
  }
}
