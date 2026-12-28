import { markRaw, toRaw, watch } from 'vue'
import Song from '../../stores/song'
import Settings from '../../stores/settingsState'
import { renderVersionState } from '../../stores/renderVersionState'
import {
  recordingHooks,
  recordingLink,
  type ClockBar,
  type RecordingClock,
  type RecordingLink,
} from '../../stores/recordingState'
import { recordingSession as session } from '../../stores/recordingSessionState'
import { selectionState } from '../../stores/selectionState'
import { typedEventBus } from '../../utils/typedEventBus'
import {
  barStarts,
  barTempo,
  mapFromTaps,
  moveBarLine,
  removeAnchor,
  secondsAt,
  shiftMap,
  tapsInBar,
  uniformMap,
  type AudioTimeMap,
  type WrittenBar,
} from '../../utils/audioTimeMap'
import { computePeaks, firstSound } from '../../utils/waveform'
import { audioGraph } from '../audio/audioGraph'
import { playback } from '../playback'
import { buildPlayOrder, type PlayedBar } from '../playback/playOrder'
import { findRecording, hashBytes, saveRecording } from './recordingFiles'
import { mixLevels, validLink } from './recordingLink'
import { RecordingPlayer } from './recordingPlayer'
import { RecordingTimeline } from './recordingTimeline'

/**
 * Playing along with a recording (Big win 27), the lazy `recording` chunk: loads the song's
 * recording (a local file, kept in IndexedDB by its hash, never uploaded), keeps the time
 * map between the song's bars and the recording, and while the recording is on, drives the
 * song clock (`recordingHooks.clock`): every bar plays at the tempo the map gives it and the
 * recording follows the clock through loops, jumps and the practice speed (pitch kept, in
 * the player worklet). The song's own tracks are mixed in under it (`audioGraph.songGain`).
 */

/** Recordings longer than this aren't decoded (memory: about 2 × 4 bytes per sample). */
const MAX_SECONDS = 20 * 60

// ----- the song in playing order

interface SongShape {
  order: PlayedBar[]
  bars: WrittenBar[]
  /** taps per bar when tapping along */
  beats: number[]
  byKey: Map<string, number>
  byBlock: Map<number, number>
  starts: number[]
}

let shape: SongShape | null = null

function keyOf(bar: PlayedBar): string {
  return `${bar.blockId}|${bar.pass}|${bar.mode}|${bar.taken.join(',')}`
}

function currentMap(): AudioTimeMap {
  return { anchors: recordingLink.current?.anchors ?? uniformMap().anchors }
}

function songShape(): SongShape {
  if (shape != null) return shape
  const meta = toRaw(Song.measureMeta)
  const order = buildPlayOrder(meta)
  let bpm = meta[0]?.bpm ?? Song.bpm
  const bars = order.map(({ blockId }) => {
    const bar = meta[blockId]
    if (bar.bpm != null) bpm = bar.bpm
    return { length: bar.numerator / bar.denominator, bpm }
  })
  const byKey = new Map<string, number>()
  const byBlock = new Map<number, number>()
  order.forEach((bar, index) => {
    byKey.set(keyOf(bar), index)
    if (!byBlock.has(bar.blockId)) byBlock.set(bar.blockId, index)
  })
  const beats = order.map(({ blockId }) => tapsInBar(meta[blockId].numerator, meta[blockId].denominator))
  shape = { order, bars, beats, byKey, byBlock, starts: barStarts(currentMap(), bars) }
  return shape
}

/** Which time through the song a bar of the scheduler's sequence is (its play order index). */
function indexOf(song: SongShape, bar: PlayedBar): number {
  return song.byKey.get(keyOf(bar)) ?? song.byBlock.get(bar.blockId) ?? 0
}

/** Bars' starts in the recording after the map changed. */
function mapChanged(): void {
  if (shape != null) shape.starts = barStarts(currentMap(), shape.bars)
  session.mapVersion += 1
}

// ----- the clock

let player: RecordingPlayer | null = null
const timeline = new RecordingTimeline()

function positionOf(song: SongShape, at: ClockBar): number {
  return secondsAt(song.starts, song.bars, indexOf(song, at.bar), at.whole)
}

const clock: RecordingClock = {
  begin() {
    shape = null
  },
  tempo(bar) {
    const song = songShape()
    return barTempo(song.starts, song.bars, indexOf(song, bar))
  },
  follow(now, rate, ahead) {
    const song = songShape()
    const actions = timeline.follow(
      { time: now.time, position: positionOf(song, now), rate },
      ahead.map((bar) => ({ time: bar.time, position: positionOf(song, bar), rate })),
    )
    if (actions.length > 0) player?.send(actions)
  },
  stop() {
    timeline.stop()
    player?.stop()
  },
}

function trackSoloed(): boolean {
  return Song.playBackInstrument.some((channel) => channel?.solo)
}

/** The recording drives the clock while it is loaded and switched on. */
function applyLink(): void {
  const link = recordingLink.current
  const drives = session.status === 'ready' && link != null && link.enabled && !session.tapping
  if (recordingHooks.clock === clock && !drives) clock.stop()
  recordingHooks.clock = drives ? clock : null
  const levels = link == null ? { recording: 1, song: 1 } : mixLevels(link, trackSoloed())
  audioGraph.songGain.gain.setTargetAtTime(drives ? levels.song : 1, audioGraph.getCurrentTime(), 0.02)
  // While tapping along the recording plays alone, so it is always heard.
  player?.setVolume(session.tapping ? link?.volume || 1 : levels.recording)
}

// ----- loading

let loadedHash: string | null = null

async function decode(bytes: ArrayBuffer): Promise<AudioBuffer> {
  try {
    return await audioGraph.context.decodeAudioData(bytes)
  } catch {
    throw new Error('This file couldn’t be read as audio. MP3, WAV, Ogg, FLAC and M4A usually work.')
  }
}

/** Hands a decoded recording to the player and draws its waveform. */
async function usePlayer(decoded: AudioBuffer): Promise<void> {
  if (decoded.duration > MAX_SECONDS) throw new Error('Recordings up to 20 minutes can be played along with.')
  const channels = Array.from({ length: Math.min(2, decoded.numberOfChannels) }, (_, i) =>
    decoded.getChannelData(i).slice(),
  )
  session.peaks = markRaw(computePeaks(channels, decoded.sampleRate))
  player ??= await RecordingPlayer.create(audioGraph.context, audioGraph.masterGain)
  player.load(channels)
}

function fail(error: unknown): void {
  session.status = 'error'
  session.message = error instanceof Error ? error.message : 'The recording couldn’t be loaded.'
  loadedHash = null
  applyLink()
}

/** A recording chosen by the player: kept in this browser and linked to the song. */
export async function openRecordingFile(file: File): Promise<void> {
  session.status = 'loading'
  session.message = `Loading ${file.name}…`
  applyLink()
  try {
    const bytes = await file.arrayBuffer()
    const hash = await hashBytes(bytes)
    let kept = true
    try {
      await saveRecording({
        hash,
        name: file.name,
        type: file.type,
        size: file.size,
        data: file,
        addedAt: Date.now(),
      })
    } catch {
      kept = false
    }
    const decoded = await decode(bytes)
    await usePlayer(decoded)
    const previous = recordingLink.current
    const same = previous?.hash === hash
    loadedHash = hash
    recordingLink.current = {
      name: file.name,
      hash,
      size: file.size,
      duration: decoded.duration,
      anchors: same ? previous.anchors : [[0, firstSound(session.peaks!)]],
      volume: previous?.volume ?? 1,
      songVolume: previous?.songVolume ?? 0.5,
      enabled: true,
      muted: false,
      solo: false,
    }
    session.status = 'ready'
    session.selectedBar = 0
    session.message = kept ? '' : 'This browser couldn’t keep the recording: open it again after a reload.'
    mapChanged()
    applyLink()
  } catch (error) {
    fail(error)
  }
}

/** The song's link changed (a song or .gt file loaded): load its recording from this browser. */
async function restoreLinked(): Promise<void> {
  // (read from a file or the browser's memory unchecked: checked here)
  if (recordingLink.current != null && recordingLink.current.hash !== loadedHash) {
    recordingLink.current = validLink(toRaw(recordingLink.current))
  }
  const link = recordingLink.current
  if (link == null) {
    loadedHash = null
    session.status = 'none'
    session.peaks = null
    session.message = ''
    applyLink()
    return
  }
  if (link.hash === loadedHash && session.status === 'ready') return
  session.status = 'loading'
  session.message = `Loading ${link.name}…`
  applyLink()
  try {
    const stored = await findRecording(link.hash)
    if (recordingLink.current?.hash !== link.hash) return
    if (stored == null) {
      loadedHash = null
      session.status = 'missing'
      session.peaks = null
      session.message = `“${link.name}” isn’t in this browser. Open the file again to play along.`
      applyLink()
      return
    }
    await usePlayer(await decode(await stored.data.arrayBuffer()))
    loadedHash = link.hash
    session.status = 'ready'
    session.message = ''
    mapChanged()
    applyLink()
  } catch (error) {
    fail(error)
  }
}

/** Takes the recording off the song (the file stays in this browser). */
export function removeRecording(): void {
  recordingLink.current = null
}

export function setEnabled(enabled: boolean): void {
  if (recordingLink.current != null) recordingLink.current.enabled = enabled
}

/** Silent, with the song still in its time; unmuting also brings back a recording that was switched off. */
export function setMuted(muted: boolean): void {
  const link = recordingLink.current
  if (link == null) return
  link.muted = muted
  if (!muted) link.enabled = true
}

export function setVolume(volume: number): void {
  if (recordingLink.current != null) recordingLink.current.volume = volume
}

export function toggleSolo(): void {
  const link = recordingLink.current
  if (link != null) link.solo = !link.solo
}

// ----- the time map

function setMap(map: AudioTimeMap): void {
  const link = recordingLink.current
  if (link == null) return
  link.anchors = map.anchors.map(([index, at]) => [index, Math.round(at * 1000) / 1000] as const)
}

/** Every bar in playing order: where it starts in the recording, its bar number, whether it is an anchor. */
export function barLines(): { index: number; seconds: number; blockId: number; anchor: boolean }[] {
  const song = songShape()
  const anchors = new Set(currentMap().anchors.map(([index]) => index))
  return song.order.map((bar, index) => ({
    index,
    seconds: song.starts[index],
    blockId: bar.blockId,
    anchor: anchors.has(index),
  }))
}

/** Where the song ends in the recording. */
export function songEnd(): number {
  const song = songShape()
  return song.starts[song.starts.length - 1]
}

export function moveBar(index: number, seconds: number): void {
  setMap(moveBarLine(currentMap(), songShape().bars, index, seconds))
  session.selectedBar = index
}

export function unpinBar(index: number): void {
  setMap(removeAnchor(currentMap(), index))
}

export function nudgeAll(seconds: number): void {
  setMap(shiftMap(currentMap(), seconds))
}

/** Back to the song's written tempo, from where bar 1 is now. */
export function resetToWrittenTempo(): void {
  setMap(uniformMap(songShape().starts[0]))
}

/** Bar 1 where the music starts, at the written tempo. */
export function startAtFirstSound(): void {
  if (session.peaks != null) setMap(uniformMap(firstSound(session.peaks)))
}

/** The average tempo the map plays the song at (quarter notes per minute), and the written one. */
export function mapTempo(): { recorded: number; written: number } | null {
  const song = songShape()
  if (song.bars.length === 0) return null
  const seconds = song.starts[song.starts.length - 1] - song.starts[0]
  const writtenSeconds = song.bars.reduce((sum, bar) => sum + (bar.length * 240) / bar.bpm, 0)
  const written = song.bars[0].bpm
  return { recorded: seconds > 0 ? (written * writtenSeconds) / seconds : written, written }
}

// ----- tapping along

/** The recording position heard from the speakers at a DOM event's time stamp. */
function heardPosition(timeStamp: number): number | null {
  const context = audioGraph.context
  const output = context.getOutputTimestamp?.()
  const time =
    output?.contextTime != null && output.performanceTime
      ? output.contextTime + (timeStamp - output.performanceTime) / 1000
      : context.currentTime - (context.outputLatency || context.baseLatency || 0)
  return timeline.positionAt(time)
}

/** Plays the recording alone from a little before bar 1; every tap marks the next beat. */
export async function startTapping(): Promise<void> {
  if (session.status !== 'ready' || player == null) return
  if (Settings.songPlaying) playback.stop()
  session.tapping = true
  session.taps = []
  session.tapBar = 0
  session.tapBeat = 0
  applyLink()
  await audioGraph.ensureContextRunning()
  const from = Math.max(0, songShape().starts[0] - 2)
  timeline.stop()
  player.send(timeline.follow({ time: audioGraph.getCurrentTime() + 0.05, position: from, rate: 1 }, []))
}

export function tap(timeStamp: number): void {
  if (!session.tapping) return
  const position = heardPosition(timeStamp)
  if (position == null) return
  session.taps.push(position)
  const beats = songShape().beats
  session.tapBeat += 1
  if (session.tapBeat >= (beats[session.tapBar] ?? 4)) {
    session.tapBeat = 0
    session.tapBar += 1
  }
}

/** Stops tapping; with `keep`, the taps become the time map. */
export function stopTapping(keep: boolean): void {
  if (!session.tapping) return
  timeline.stop()
  player?.stop()
  session.tapping = false
  const map = keep ? mapFromTaps(session.taps, songShape().beats) : null
  if (map != null) setMap(map)
  session.taps = []
  applyLink()
}

// ----- playing

/** Where the recording is playing now (seconds, as heard), or null. */
export function playheadPosition(): number | null {
  if (!timeline.playing) return null
  const context = audioGraph.context
  return timeline.positionAt(context.currentTime - (context.outputLatency || context.baseLatency || 0))
}

/** Moves the cursor (and playback, if playing) to the bar that plays at `seconds`. */
export function goToBar(index: number): void {
  const bar = songShape().order[index]
  if (bar == null) return
  const trackId = Song.currentTrackId
  const voiceId = Song.currentVoiceId
  session.selectedBar = index
  playback.jumpToBeat(trackId, bar.blockId, voiceId, 0)
  if (Song.findBeat({ trackId, blockId: bar.blockId, voiceId, beatId: 0 })) {
    typedEventBus.emit('navigation.setClickedPos', {
      trackId,
      blockId: bar.blockId,
      voiceId,
      beatId: 0,
      string: selectionState.cursor.string,
    })
  }
}

// ----- wiring

let started = false

/** Follows the song's link; once, when the chunk is first loaded. */
export function startRecordingSession(): void {
  if (started) return
  started = true
  watch(
    () => recordingLink.current?.hash ?? null,
    () => void restoreLinked(),
    { immediate: true },
  )
  watch(
    () => JSON.stringify(recordingLink.current?.anchors ?? null),
    () => mapChanged(),
  )
  watch(
    () => {
      const link = recordingLink.current
      return [link?.enabled, link?.volume, link?.songVolume, link?.muted, link?.solo, trackSoloed()]
    },
    () => applyLink(),
  )
  // bars added, removed or repeated differently: the play order changes
  watch(
    () => renderVersionState.song,
    () => {
      shape = null
      session.mapVersion += 1
    },
  )
}

export type { RecordingLink }
