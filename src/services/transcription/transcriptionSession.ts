import { markRaw } from 'vue'
import Song from '../../stores/song'
import { recordingLink } from '../../stores/recordingState'
import {
  newPart,
  STANDARD_TUNINGS,
  transcriptionState as state,
  type GuitarSource,
  type RecordingKind,
  type Sensitivity,
  type TranscribedKind,
} from '../../stores/transcriptionState'
import { tapsInBar, type TimeAnchor } from '../../utils/audioTimeMap'
import { audioGraph } from '../audio/audioGraph'
import { applyImportedSong } from '../midiImport'
import { playback } from '../playback'
import { openRecordingFile, startRecordingSession } from '../recording/recordingSession'
import { confirmReplaceUnsavedSong } from '../songAutosave'
import { importSongBytes } from '../songImport'
import { showUserError } from '../userNotifications'
import type { ListenReply, ListenRequest } from './basicPitchWorker'
import { guessTempo, steadyBarLines, tappedBarLines, TEMPO_RANGE, type BarLines, type Meter } from './beatMap'
import { MODEL_SAMPLE_RATE, type HeardNote } from './noteExtraction'
import { songFromParts, type TranscribedInstrument } from './notesToSong'
import { RecordingPreview } from './recordingPreview'
import { monoAt, splitRecording, type SplitRecording } from './separation'

/**
 * "Song from audio" (a trial, only in the dev server): a recording of one guitar or bass,
 * or of a band, which is split into its parts first (`separation.ts`) → the notes in it (Basic
 * Pitch, a worker per part) → its beats (tapped or steady) → a new song, with the recording
 * linked so both play together. The recording never leaves the browser.
 */

/** Longer recordings aren't read (memory, and the wait). */
const MAX_MINUTES: Record<RecordingKind, number> = {
  solo: 10,
  // Splitting holds all parts in memory, about 170 MB a minute.
  band: 7,
}
/** How sure a note start must be, per sensitivity ('normal' is what scored best in the trial). */
const ONSET_LEVELS: Record<Sensitivity, number> = { few: 0.75, normal: 0.6, many: 0.4 }

/**
 * The new song next to its recording: a finished recording is some 15 dB louder than the tab's
 * instruments, which couldn't be heard under it.
 */
const CHECKING_LEVELS = { volume: 0.3, songVolume: 1 }

const INSTRUMENTS: Record<TranscribedKind, Omit<TranscribedInstrument, 'tuning'>> = {
  guitar: { name: 'Guitar', program: 25, frets: 22, planned: true },
  bass: { name: 'Bass', program: 33, frets: 17, planned: false },
}

/** Who listens to a part (in the order of `state.parts`). */
interface Listener {
  worker: Worker
  /** the part alone, also to play it */
  audio: Float32Array
  progress: number
  /** the latest request for notes: answers to earlier ones are dropped */
  request: number
  heard: boolean
}

let file: File | null = null
let buffer: AudioBuffer | null = null
let listeners: Listener[] = []
/** The parts of a band recording, and what cancels making them. */
let split: SplitRecording | null = null
let splitting: AbortController | null = null
const preview = new RecordingPreview()

function fail(message: string): void {
  closeRecording()
  state.error = message
}

// ----- listening

/** Starts a worker on a part, in place of the one it had. */
function listenTo(index: number, audio: Float32Array): void {
  listeners[index]?.worker.terminate()
  const worker = new Worker(new URL('./basicPitchWorker.ts', import.meta.url), { type: 'module' })
  const listener: Listener = { worker, audio, progress: 0, request: 0, heard: false }
  listeners[index] = listener
  worker.onmessage = ({ data }: MessageEvent<ListenReply>) => onReply(index, data)
  worker.onerror = () => fail('The note recognition could not start.')
  state.phase = 'listening'
  state.progress = 0
  const message: ListenRequest = { type: 'listen', audio }
  worker.postMessage(message)
}

function onReply(index: number, reply: ListenReply): void {
  const listener = listeners[index]
  if (reply.type === 'progress') {
    listener.progress = reply.fraction
    state.progress = listeners.reduce((sum, { progress }) => sum + progress, 0) / listeners.length
  } else if (reply.type === 'heard') askForNotes(index)
  else if (reply.type === 'error') fail(reply.message)
  else if (reply.id === listener.request) takeNotes(index, reply.notes)
}

function askForNotes(index: number): void {
  const listener = listeners[index]
  const { kind, tuning } = state.parts[index]
  listener.request += 1
  const message: ListenRequest = {
    type: 'notes',
    id: listener.request,
    options: {
      lowest: tuning[0],
      highest: tuning[tuning.length - 1] + INSTRUMENTS[kind].frets,
      onset: ONSET_LEVELS[state.sensitivity],
    },
  }
  listener.worker.postMessage(message)
}

function takeNotes(index: number, notes: HeardNote[]): void {
  state.parts[index].notes = markRaw(notes)
  listeners[index].heard = true
  if (listeners.some((listener) => !listener.heard)) return
  // The bar start stays where it was when the notes change.
  const barStart = state.notes[state.barNote]?.start
  const all = state.parts.flatMap((part) => part.notes).sort((a, b) => a.start - b.start)
  state.notes = markRaw(all)
  state.barNote = barStart == null ? 0 : nearestNote(barStart)
  if (barStart == null) state.bpm = roundTempo(guessTempo(all) ?? 120)
  state.phase = 'ready'
}

function nearestNote(seconds: number): number {
  let nearest = 0
  state.notes.forEach((note, i) => {
    if (Math.abs(note.start - seconds) < Math.abs(state.notes[nearest].start - seconds)) nearest = i
  })
  return nearest
}

// ----- the recording

function splitBand(decoded: AudioBuffer): Promise<SplitRecording> {
  state.phase = 'splitting'
  const { signal } = (splitting = new AbortController())
  return splitRecording(decoded, MODEL_SAMPLE_RATE, signal, (step, fraction) => {
    if (signal.aborted) return
    state.splitStep = step
    state.progress = fraction
  })
}

export async function openForTranscription(chosen: File): Promise<void> {
  closeRecording()
  file = chosen
  state.phase = 'decoding'
  state.fileName = chosen.name
  // Cancelled, or another file opened meanwhile.
  const outdated = () => file !== chosen
  try {
    const decoded = await audioGraph.context.decodeAudioData(await chosen.arrayBuffer()).catch(() => {
      throw new Error('This file couldn’t be read as audio. MP3, WAV, Ogg, FLAC and M4A usually work.')
    })
    const limit = MAX_MINUTES[state.recording]
    if (decoded.duration > limit * 60)
      throw new Error(`Recordings up to ${limit} minutes can be turned into a song.`)
    if (outdated()) return
    buffer = decoded
    state.duration = decoded.duration
    if (state.recording === 'band') {
      const parts = await splitBand(decoded)
      if (outdated()) return
      split = parts
      state.parts.forEach(({ kind }, i) =>
        listenTo(i, kind === 'bass' ? parts.bass : parts[state.guitarSource]),
      )
    } else {
      const audio = await monoAt(decoded, MODEL_SAMPLE_RATE)
      if (!outdated()) listenTo(0, audio)
    }
  } catch (error) {
    if (!outdated()) fail(error instanceof Error ? error.message : String(error))
  }
}

/** Forgets the recording and stops everything running for it. */
export function closeRecording(): void {
  stopPreview()
  splitting?.abort()
  splitting = null
  split = null
  for (const { worker } of listeners) worker.terminate()
  listeners = []
  file = null
  buffer = null
  for (const part of state.parts) {
    part.notes = markRaw([])
    part.use = true
  }
  Object.assign(state, {
    phase: 'empty',
    progress: 0,
    error: '',
    fileName: '',
    duration: 0,
    notes: markRaw([]),
    barNote: 0,
    taps: [],
    position: 0,
  })
}

// ----- what it is

/** Before a recording is opened: a band gets split into its parts. */
export function chooseRecordingKind(recording: RecordingKind): void {
  state.recording = recording
  state.parts = recording === 'band' ? [newPart('guitar'), newPart('bass')] : [newPart('guitar')]
}

export function chooseInstrument(index: number, kind: TranscribedKind): void {
  state.parts[index].kind = kind
  chooseTuning(index, STANDARD_TUNINGS[kind])
}

export function chooseTuning(index: number, tuning: readonly number[]): void {
  state.parts[index].tuning = [...tuning]
  if (state.phase === 'ready') askForNotes(index)
}

export function chooseSensitivity(sensitivity: Sensitivity): void {
  state.sensitivity = sensitivity
  if (state.phase === 'ready') state.parts.forEach((_, index) => askForNotes(index))
}

/** The guitar track from all melody instruments, or only from what the split took for guitar. */
export function chooseGuitarSource(source: GuitarSource): void {
  state.guitarSource = source
  if (split == null || state.phase !== 'ready') return
  stopPreview()
  listenTo(
    state.parts.findIndex((part) => part.kind === 'guitar'),
    split[source],
  )
}

// ----- the beat

function roundTempo(bpm: number): number {
  return Math.round(Math.min(TEMPO_RANGE.max, Math.max(TEMPO_RANGE.min, bpm)) * 100) / 100
}

/** A tempo the player typed (or doubled, halved): the best fit close to it. */
export function chooseTempo(bpm: number): void {
  if (!(bpm > 0)) return
  const wanted = roundTempo(bpm)
  state.bpm = roundTempo(guessTempo(state.notes, wanted) ?? wanted)
}

export function chooseMeter(meter: Meter): void {
  stopPreview()
  state.meter = meter
  // The taps were counted in the old one.
  state.taps = []
}

/** Another note starts a bar: the next or previous one that isn't part of the same chord. */
export function stepBarNote(direction: 1 | -1): void {
  const from = state.notes[state.barNote]?.start
  if (from == null) return
  let index = state.barNote
  while (state.notes[index] != null && Math.abs(state.notes[index].start - from) < 0.045) index += direction
  if (state.notes[index] != null) state.barNote = index
}

export function barLines(): BarLines | null {
  const { notes, meter } = state
  if (notes.length === 0) return null
  if (state.beat === 'tapped') return tappedBarLines(state.taps, meter, notes)
  return steadyBarLines({ bpm: state.bpm, firstBar: notes[state.barNote].start }, meter, notes)
}

function beatsOf(lines: BarLines): { time: number; accent: boolean }[] {
  const perBar = tapsInBar(state.meter.numerator, state.meter.denominator)
  return lines.slice(0, -1).flatMap((line, bar) =>
    Array.from({ length: perBar }, (_, beat) => ({
      time: line + ((lines[bar + 1] - line) * beat) / perBar,
      accent: beat === 0,
    })),
  )
}

async function startPreview(kind: 'tapping' | 'checking'): Promise<void> {
  if (buffer == null || state.phase !== 'ready') return
  if (Song.tracks.length > 0) playback.stop()
  stopPreview()
  const lines = kind === 'checking' ? barLines() : null
  if (kind === 'checking' && lines == null) return
  const first = state.notes[0]?.start ?? 0
  state.position = Math.max(0, first - 2)
  state.playing = kind
  await preview.play(
    buffer,
    state.position,
    lines == null ? [] : beatsOf(lines),
    () => (state.playing = null),
  )
}

/** Plays the recording; every `tap` marks the next beat, the first one starting bar 1. */
export function startTapping(): Promise<void> {
  state.taps = []
  return startPreview('tapping')
}

/** Plays the recording with a click on every beat, to hear whether they are right. */
export function startChecking(): Promise<void> {
  return startPreview('checking')
}

/** Plays one part of the recording alone. */
export async function playPart(index: number): Promise<void> {
  const audio = listeners[index]?.audio
  if (audio == null || state.phase !== 'ready') return
  if (Song.tracks.length > 0) playback.stop()
  stopPreview()
  const part = new AudioBuffer({ length: audio.length, sampleRate: MODEL_SAMPLE_RATE })
  part.copyToChannel(audio, 0)
  state.position = 0
  state.playing = 'part'
  state.playingPart = index
  await preview.play(part, 0, [], () => (state.playing = null))
}

export function tap(timeStamp: number): void {
  if (state.playing !== 'tapping') return
  const at = preview.heardAt(timeStamp)
  const last = state.taps[state.taps.length - 1]
  // A finger bouncing on the key isn't a beat.
  if (at < 0 || (last != null && at - last < 0.1)) return
  state.taps.push(at)
}

export function stopPreview(): void {
  preview.stop()
  state.playing = null
}

export function updatePosition(): void {
  if (state.playing != null) state.position = Math.min(state.duration, Math.max(0, preview.heardAt()))
}

// ----- the song

function linkAnchors(lines: BarLines): TimeAnchor[] {
  const all = lines.slice(0, Song.measureMeta.length + 1).map((seconds, bar): TimeAnchor => [bar, seconds])
  // A steady beat needs only its ends; every tapped bar keeps its own time.
  return state.beat === 'steady' ? [all[0], all[all.length - 1]] : all
}

/** Replaces the song with the transcription and links the recording. False when the player keeps the old one. */
export async function createSong(): Promise<boolean> {
  const lines = barLines()
  const recording = file
  if (lines == null || recording == null || state.phase !== 'ready') return false
  const title = recording.name.replace(/\.[^.]+$/, '')
  if (!confirmReplaceUnsavedSong(title)) return false
  stopPreview()
  state.phase = 'creating'
  state.error = ''
  try {
    const parts = state.parts
      .filter((part) => part.use)
      .map(({ kind, tuning, notes }) => ({ instrument: { ...INSTRUMENTS[kind], tuning }, notes }))
    const song = songFromParts(parts, lines, state.meter, title)
    // The usual import path (it puts the old song back if anything fails), with the song at hand
    // in place of a file; the bytes only have to be there.
    importSongBytes(`${title}.mid`, new Uint8Array(1), { midi: () => song, applyMidi: applyImportedSong })
    startRecordingSession()
    await openRecordingFile(recording)
    // Loading the song closed the dialogs, so from here on only the banner is seen.
    const link = recordingLink.current
    if (link != null) Object.assign(link, CHECKING_LEVELS, { anchors: linkAnchors(lines) })
    else showUserError('The song was created, but its recording could not be linked to it.')
    state.phase = 'ready'
    return true
  } catch (error) {
    console.error('Creating the song failed', error)
    state.phase = 'ready'
    showUserError(`The song could not be created: ${error instanceof Error ? error.message : String(error)}`)
    return false
  }
}
