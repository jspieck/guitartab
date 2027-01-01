import type { Beat, MeasureMetaInfo, Track } from '../../types/song'
import Duration from '../../utils/duration'
import { isBarMuted } from '../../utils/mutedBars'

/** The notes of a track's bars as small bars by time and pitch, for the sequencer's rows. */

interface PreviewSong {
  measures: readonly (readonly Beat[][][])[]
  measureMeta: readonly MeasureMetaInfo[]
  tracks: readonly Track[]
}

export interface PreviewNote {
  /** 0–1 in the bar */
  start: number
  length: number
  /** 0 (lowest) – 1 (highest note of the track) */
  height: number
  /** the track is silent in this bar */
  muted: boolean
}

/** Higher is higher up; drums by their tab line. */
function pitchOf(track: Track, string: number, fret: number): number {
  return track.drumMap ? string : (track.strings[string] ?? 0) + fret
}

/** The track's lowest and highest note, at least an octave apart so that a riff isn't blown up. */
export function pitchRange(song: PreviewSong, trackId: number): [number, number] {
  const track = song.tracks[trackId]
  let [low, high] = [Infinity, -Infinity]
  for (const bar of song.measures[trackId] ?? [])
    for (const voice of bar)
      for (const beat of voice ?? [])
        beat.notes?.forEach((note, string) => {
          if (note == null) return
          const pitch = pitchOf(track, string, note.fret)
          low = Math.min(low, pitch)
          high = Math.max(high, pitch)
        })
  if (low > high) return [0, 1]
  const missing = Math.max(0, (track.drumMap ? 3 : 12) - (high - low)) / 2
  return [low - missing, high + missing]
}

export function previewNotes(
  song: PreviewSong,
  trackId: number,
  bar: number,
  [low, high]: readonly [number, number],
): PreviewNote[] {
  const track = song.tracks[trackId]
  const ticks = Duration.getDurationOfBar(song.measureMeta[bar])
  const muted = isBarMuted(track, bar)
  const notes: PreviewNote[] = []
  for (const voice of song.measures[trackId]?.[bar] ?? []) {
    let at = 0
    for (const beat of voice ?? []) {
      const length = Duration.getDurationOfNote(beat, false)
      beat.notes?.forEach((note, string) => {
        if (note == null) return
        const height = (pitchOf(track, string, note.fret) - low) / (high - low)
        notes.push({ start: at / ticks, length: length / ticks, height, muted })
      })
      at += length
    }
  }
  return notes
}

/** Whether notes on this background are drawn dark (else light). */
export function darkOn(color: string): boolean {
  const parts = color.startsWith('#')
    ? [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16))
    : (color.match(/\d+/g) ?? []).map(Number)
  const [red = 0, green = 0, blue = 0] = parts
  return (red * 299 + green * 587 + blue * 114) / 1000 > 125
}
