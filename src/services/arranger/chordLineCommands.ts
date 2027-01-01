import { toRaw } from 'vue'
import Song, { type Beat, type Chord } from '../../stores/song'
import { songState } from '../../stores/songState'
import { announce } from '../../stores/announcerState'
import { showNotification } from '../../stores/notificationState'
import {
  barPosition,
  barStarts,
  chordLineOf,
  chordSpans,
  NO_CHORD,
  placeChord,
  removeChord,
  resizeChord,
  type ChordLineChange,
} from '../../utils/chordLine'
import { parseChordName, type ParsedChord } from '../../utils/musicTheory'
import { audioGraph } from '../audio/audioGraph'
import { samplePlayer } from '../audio/samplePlayer'
import { isDrumTrack } from '../drumMixer'
import { editTransaction, recordBarEdit, undoHistory, type EditCommand } from '../editor/editCommands'
import { redrawTrack } from '../editor/layoutInvalidation'
import { setLibraryChord } from '../editor/songSettingsCommands'
import { beatStart } from '../harmonyContext'

/**
 * Edits of the song's chord line (Big win 53), each one undo step. Positions are ticks from
 * the song's start (`utils/chordLine.ts`).
 */

const metas = () => toRaw(toRaw(songState).measureMeta)

function applyChange(label: string, change: ChordLineChange): EditCommand | null {
  if (change.size === 0) return null
  return recordBarEdit(label, { trackId: Song.currentTrackId, blockIds: [...change.keys()] }, () => {
    for (const [bar, chords] of change) {
      if (chords.length > 0) Song.measureMeta[bar].chords = chords
      else delete Song.measureMeta[bar].chords
    }
  })
}

const place = (at: number) => `bar ${barPosition(barStarts(metas()), at).bar + 1}`

/**
 * Writes a chord at `at`, up to `end` (default: the next chord). `instead` is the edit that
 * wrote the chord tried before: it is taken back first, so trying five chords is one undo step.
 */
export function writeChord(
  at: number,
  name: string,
  { end, instead }: { end?: number; instead?: EditCommand | null } = {},
): EditCommand | null {
  if (instead != null && undoHistory.peek() === instead) undoHistory.undo()
  const command = applyChange(`Chord ${name}`, placeChord(metas(), at, name, end))
  if (command) announce(`${name === NO_CHORD ? 'No chord' : name} at ${place(at)}`)
  return command
}

export function deleteChord(at: number): void {
  const name = chordSpans(metas()).find(({ start }) => start === at)?.name
  if (name != null && applyChange(`Delete chord ${name}`, removeChord(metas(), at)))
    announce(`Deleted ${name} at ${place(at)}`)
}

export function setChordEnd(at: number, end: number): void {
  applyChange('Chord length', resizeChord(metas(), at, end))
}

export function clearChordLine(): void {
  applyChange('Clear the chord line', chordLineOf(metas(), []))
}

// --- From and to the chord names on the tracks ------------------------------------------------

/** The chord names of a track (first voice) per bar. */
function namesOnTrack(trackId: number) {
  return toRaw(toRaw(songState).measures[trackId]).map((voices) => {
    const beats = toRaw(voices)?.[0] ?? []
    return beats.flatMap((beat, beatId) => {
      const name = beat?.chord?.name?.trim()
      return name ? [{ tick: Math.round(beatStart(beats, beatId)), name }] : []
    })
  })
}

/** The track whose chord names say most: the shown one if it has any, else the one with the most. */
export function trackWithChordNames(): number | null {
  const counts = Song.tracks.map((_, trackId) => namesOnTrack(trackId).flat().length)
  if (counts[Song.currentTrackId] > 0) return Song.currentTrackId
  const most = Math.max(0, ...counts)
  return most > 0 ? counts.indexOf(most) : null
}

/** Fills the line from the chord names above a track's beats (in place of what it says now). */
export function fillChordLine(): boolean {
  const trackId = trackWithChordNames()
  if (trackId == null) {
    showNotification('No track has chord names to take over.', 'info')
    return false
  }
  const command = applyChange('Fill the chord line', chordLineOf(metas(), namesOnTrack(trackId)))
  const count = chordSpans(metas()).length
  if (command) announce(`Chord line filled with ${count} chords`)
  return command != null
}

function diagramOf(
  name: string,
  trackId: number,
  voicings: typeof import('../jam/voicings'),
  known: Chord | undefined,
): Chord {
  if (known) return structuredClone(toRaw(known))
  const parsed = parseChordName(name)
  const strings = Song.tracks[trackId].numStrings
  if (parsed == null || strings !== 6)
    return { ...Song.defaultChord(), name, frets: Array.from({ length: strings }, () => -1), display: false }
  return { ...voicings.chordDiagram(parsed, voicings.builtInVoicing(parsed)), name }
}

/**
 * Writes the line's chords as names above a track's beats (in place of the names there), so
 * that they print and go into the other file formats. A chord that changes inside a beat goes
 * to that beat if no other does.
 */
export async function writeChordsToTrack(trackId: number): Promise<void> {
  const voicings = await import('../jam/voicings')
  const starts = barStarts(metas())
  let left = 0
  editTransaction('Chord names above the tab', () => {
    const blockIds = metas().map((_, bar) => bar)
    const used = new Map<string, Chord>()
    recordBarEdit('Chord names above the tab', { trackId, blockIds }, () => {
      const bars = Song.measures[trackId]
      for (const voices of bars) for (const beat of voices?.[0] ?? []) delete beat.chord
      for (const { name, start } of chordSpans(metas())) {
        const { bar, tick } = barPosition(starts, start)
        const beat = beatAt(bars[bar]?.[0] ?? [], tick)
        if (beat == null || beat.chord != null) {
          left += 1
          continue
        }
        const chord = diagramOf(name, trackId, voicings, Song.chordsMap[trackId]?.get(name))
        beat.chord = chord
        if (name !== NO_CHORD) used.set(name, chord)
      }
    })
    for (const [name, chord] of used)
      if (!Song.chordsMap[trackId]?.has(name)) setLibraryChord(trackId, structuredClone(toRaw(chord)))
  })
  redrawTrack(Song.currentTrackId, Song.currentVoiceId)
  const text =
    left > 0 ? ` ${left === 1 ? 'One chord has' : `${left} chords have`} no beat of their own there.` : ''
  showNotification(`The chords are written above ${Song.tracks[trackId].name || 'the track'}.${text}`, 'info')
}

/** The beat sounding at a tick of a bar. */
function beatAt(beats: Beat[], tick: number): Beat | undefined {
  let found: Beat | undefined
  for (const [beatId, beat] of beats.entries()) if (beatStart(beats, beatId) <= tick + 0.5) found = beat
  return found
}

// --- Hearing ---------------------------------------------------------------------------------

/** A chord for the ear: its bass note low, its tones from about E3 up, close together. */
export function chordPitches(chord: ParsedChord): number[] {
  const bass = 40 + ((chord.bass - 4 + 12) % 12)
  const root = 52 + ((chord.root - 4 + 12) % 12)
  const tones = chord.intervals.map((interval) => {
    const pitch = root + interval
    return pitch > 69 ? pitch - 12 : pitch
  })
  return [bass, ...new Set(tones)].sort((a, b) => a - b)
}

/** Plays a chord once, on the shown track's instrument (the first pitched one for drums). */
export function hearChord(name: string): void {
  const chord = parseChordName(name)
  const order = [Song.currentTrackId, ...Song.tracks.map((_, trackId) => trackId)]
  const trackId = order.find((id) => !isDrumTrack(id))
  if (chord == null || trackId == null) return
  const now = audioGraph.getCurrentTime()
  chordPitches(chord).forEach((pitch, i) => {
    samplePlayer.playPitch(
      trackId,
      0,
      pitch,
      0.9,
      now + i * 0.018,
      1.6,
      Song.defaultMeasure(),
      Song.defaultNote(),
    )
  })
}
