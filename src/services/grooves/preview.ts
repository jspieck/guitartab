import { watch } from 'vue'
import type { DrumBar } from '../../data/grooves/bars'
import { parseMeter, type MeterName } from '../../data/grooves/format'
import type { HitStrength } from '../../utils/drumGrid'
import { groovePreviewState } from '../../stores/groovePreviewState'
import { listeningHooks } from '../../stores/listeningMarksState'
import { getPlaybackRate } from '../../stores/practiceState'
import { type ClockBar, type RecordingClock, recordingHooks } from '../../stores/recordingState'
import { showNotification } from '../../stores/notificationState'
import { selectionState } from '../../stores/selectionState'
import Settings from '../../stores/settingsState'
import Song from '../../stores/song'
import { DRUM_KIT, presetKey, soundFontState, whenPresetsLoaded } from '../../stores/soundFontState'
import { velocityOf } from '../../utils/noteVelocity'
import { audioGraph } from '../audio/audioGraph'
import { FIRST_DRUM_NOTE, noteToDrum } from '../audio/drumKit'
import { createNoteFilter, scheduleVolumeEnvelope } from '../audio/soundFont/envelope'
import { synth } from '../audio/soundFont/synth'
import { clearRange, applyRangeAsLoop, extendRange, orderedRange, startRange } from '../editor/rangeSelection'
import playback from '../playback'
import { spw } from '../playback/tempo'
import { loopBars } from '../sectionLoops'
import { type BarRange, grooveTrack } from './fillCommands'

/**
 * Hearing a groove before it is written (Big win 52). The song is never changed for it: alone,
 * the planned bars loop on a clock of their own; with the song, playback runs as always and the
 * planned hits are scheduled next to it, on the song's clock (the hook a recording uses), while
 * the song's own drum track is left out.
 */

/** Hits are scheduled this far ahead (seconds). */
const AHEAD = 0.2
const TICK_MS = 40
/** Two times closer than this are the same hit, asked for again. */
const SAME_HIT = 0.005

// ---------------------------------------------------------------------------
// The sound of one hit: the SoundFont's drum kit, as loud as a note of the song

const LEVEL: Record<HitStrength, number> = { ghost: 0.6, normal: 1, accent: 1.25 }
const MEZZOFORTE = 0.2 * 0.9

interface Queued {
  start: number
  gain: GainNode
  sources: AudioBufferSourceNode[]
}

class HitPlayer {
  private queued: Queued[] = []
  /** The hi-hat's last hit: closing it ends the open one. */
  private readonly classes = new Map<number, GainNode>()

  play(drum: number, strength: HitStrength, start: number): void {
    if (noteToDrum.get(drum)?.[4] === false) return
    const { context } = audioGraph
    const note = { ghost: strength === 'ghost', accentuated: strength === 'accent' }
    const voices = synth.noteOn(DRUM_KIT, drum, velocityOf({ dynamic: 'mf' } as never, note as never), 9)
    if (voices == null) return
    const gain = context.createGain()
    gain.connect(audioGraph.busses[grooveTrack()]?.input ?? audioGraph.songGain)
    const piece = audioGraph.drumBusses[drum - FIRST_DRUM_NOTE]?.volume.gain.value ?? 1
    const { exclusiveClass } = voices[0]
    if (exclusiveClass) {
      const previous = this.classes.get(exclusiveClass)
      previous?.gain.setValueAtTime(previous.gain.value, start)
      previous?.gain.linearRampToValueAtTime(0, start + 0.01)
      this.classes.set(exclusiveClass, gain)
    }
    const sources = voices.map((voice) => {
      const source = context.createBufferSource()
      source.buffer = voice.buffer
      source.playbackRate.value = voice.playBackRate
      const envelope = context.createGain()
      const peak = MEZZOFORTE * LEVEL[strength] * piece * voice.gain
      const end = scheduleVolumeEnvelope(envelope.gain, voice, peak, start, 1)
      source.start(start)
      source.stop(end + 0.05)
      const filter = createNoteFilter(context, voice, start)
      const pan = context.createStereoPanner()
      pan.pan.value = Math.max(-1, Math.min(1, voice.pan))
      if (filter) source.connect(filter).connect(envelope)
      else source.connect(envelope)
      envelope.connect(pan).connect(gain)
      return source
    })
    const { currentTime } = context
    this.queued = this.queued.filter((hit) => hit.start > currentTime - 3)
    this.queued.push({ start, gain, sources })
  }

  /** Takes back the hits that haven't sounded yet, and fades out the rest when `all`. */
  cancel(all: boolean): void {
    const now = audioGraph.getCurrentTime()
    for (const { start, gain, sources } of this.queued) {
      if (start > now) gain.disconnect()
      else if (all) gain.gain.setTargetAtTime(0, now, 0.02)
      if (start > now || all) for (const source of sources) source.stop(start > now ? start : now + 0.1)
    }
    this.queued = all ? [] : this.queued.filter((hit) => hit.start <= now)
    if (all) this.classes.clear()
  }
}

const hits = new HitPlayer()

// ---------------------------------------------------------------------------
// Which hits sound when

/** A bar that sounds from `time` on (`whole`: whole notes already gone by then). */
export interface SoundingBar {
  bar: DrumBar | null
  time: number
  whole: number
  /** Seconds per whole note, and whole notes in the bar. */
  secondsPerWhole: number
  length: number
}

/** The hits of some bars between two times (`from` itself not included). Pure. */
export function hitsBetween(bars: readonly SoundingBar[], from: number, until: number) {
  return bars.flatMap(({ bar, time, whole, secondsPerWhole, length }) =>
    (bar ?? []).flatMap((step, i) => {
      const at = time + ((i / bar!.length) * length - whole) * secondsPerWhole
      if (at <= from || at > until || i / bar!.length < whole / length - 1e-6) return []
      return [...step].map(([drum, strength]) => ({ drum, strength, at }))
    }),
  )
}

const wholesIn = (meter: MeterName) => {
  const { numerator, denominator } = parseMeter(meter)
  return numerator / denominator
}

let stopCurrent: (() => void) | null = null
/** Counts starts, so that a Play still waiting for the sounds knows it was overtaken. */
let request = 0

/** Ends the preview (and playback, when it plays with the song). */
export function stopGroovePreview(): void {
  request += 1
  const stop = stopCurrent
  stopCurrent = null
  stop?.()
  Object.assign(groovePreviewState, { playing: null, loading: false, withSong: false, bar: -1 })
}

/** Waits for the drum sounds. False when they can't be loaded or something else was started. */
async function soundsReady(): Promise<boolean> {
  const mine = (request += 1)
  void audioGraph.ensureContextRunning()
  // asking for a drum makes a streamed SoundFont fetch the kit next
  if (soundFontState.status !== 'loading') synth.noteOn(DRUM_KIT, 36, 90, 9)
  groovePreviewState.loading = true
  await whenPresetsLoaded([presetKey(DRUM_KIT)])
  if (mine !== request) return false
  groovePreviewState.loading = false
  if (soundFontState.status !== 'failed') return true
  stopGroovePreview()
  showNotification('The drum sounds could not be loaded.', 'error')
  return false
}

export interface LoopBar {
  bar: DrumBar | null
  meter: MeterName
  bpm: number
}

/** Loops bars of drums alone. `bars` is asked for every bar, so options changed meanwhile are heard. */
export async function previewAlone(id: string, bars: () => readonly LoopBar[]): Promise<boolean> {
  stopGroovePreview()
  if (Settings.songPlaying) playback.stop()
  groovePreviewState.playing = id
  if (!(await soundsReady())) return false
  let index = 0
  let start = audioGraph.getCurrentTime() + 0.08
  let scheduled = start - 1
  const sounding = (at: number): SoundingBar | null => {
    const list = bars()
    if (list.length === 0) return null
    const { bar, meter, bpm } = list[index % list.length]
    return { bar, time: at, whole: 0, secondsPerWhole: spw(bpm), length: wholesIn(meter) }
  }
  const tick = () => {
    const now = audioGraph.getCurrentTime()
    for (;;) {
      const bar = sounding(start)
      if (bar == null) return stopGroovePreview()
      const end = start + bar.length * bar.secondsPerWhole
      // a page in the background ticks rarely: what is long over is skipped, not played at once
      for (const hit of hitsBetween([bar], Math.max(scheduled, now - 0.02), now + AHEAD))
        hits.play(hit.drum, hit.strength, hit.at)
      scheduled = Math.max(scheduled, Math.min(now + AHEAD, end - 1e-6))
      if (now >= start) groovePreviewState.bar = index % bars().length
      if (end > now + AHEAD) return
      start = end
      index += 1
    }
  }
  const timer = setInterval(tick, TICK_MS)
  // Play pressed for the song: the song it is
  const unwatch = watch(
    () => Settings.songPlaying,
    (playing) => playing && stopGroovePreview(),
  )
  stopCurrent = () => {
    clearInterval(timer)
    unwatch()
    hits.cancel(true)
  }
  tick()
  return true
}

/** The tempo of every bar as written. */
function tempoMap(): number[] {
  let bpm = Song.bpm
  return Song.measureMeta.map((meta) => (bpm = meta.bpm ?? bpm))
}

/**
 * Plays the song over `range` in a loop with the planned drums instead of its own. The loop and
 * the play position are the user's again afterwards. `bars(i)` is the bar at place `i` of the range.
 */
export async function previewWithSong(
  id: string,
  range: BarRange,
  bars: (place: number) => DrumBar | null,
): Promise<boolean> {
  stopGroovePreview()
  if (Settings.songPlaying) playback.stop()
  Object.assign(groovePreviewState, { playing: id, withSong: true })
  if (!(await soundsReady())) return false
  const restoreRange = rememberRange()
  const inner = recordingHooks.clock
  const tempos = tempoMap()
  let scheduled = -1
  const mutedBefore = listeningHooks.mutedTrack
  let rate = getPlaybackRate()

  const clock: RecordingClock = {
    begin: () => inner?.begin(),
    tempo: (bar) => inner?.tempo(bar) ?? tempos[bar.blockId] ?? Song.bpm,
    follow(now, speed, ahead) {
      inner?.follow(now, speed, ahead)
      const time = audioGraph.getCurrentTime()
      if (speed !== rate) {
        hits.cancel(false)
        rate = speed
        scheduled = time
      }
      const sounding = [now, ...ahead].map((at) => soundingBar(at))
      for (const hit of hitsBetween(sounding, Math.max(scheduled + SAME_HIT, time - 0.02), time + AHEAD)) {
        hits.play(hit.drum, hit.strength, hit.at)
        scheduled = Math.max(scheduled, hit.at)
      }
      groovePreviewState.bar = now.bar.blockId - range.first
    },
    stop() {
      inner?.stop()
      // playback was stopped somewhere else (the transport, the space bar)
      if (stopCurrent === stop) stopGroovePreview()
    },
  }
  const soundingBar = ({ time, bar, whole }: ClockBar): SoundingBar => {
    const meta = Song.measureMeta[bar.blockId]
    const place = bar.blockId - range.first
    return {
      bar: bar.blockId <= range.last && place >= 0 ? bars(place) : null,
      time,
      whole,
      secondsPerWhole: spw(clock.tempo(bar)),
      length: meta ? meta.numerator / meta.denominator : 1,
    }
  }
  const stop = () => {
    if (recordingHooks.clock === clock) recordingHooks.clock = inner
    listeningHooks.mutedTrack = mutedBefore
    if (Settings.songPlaying) playback.stop()
    hits.cancel(true)
    restoreRange()
  }
  stopCurrent = stop
  loopBars(range.first, range.last)
  recordingHooks.clock = clock
  listeningHooks.mutedTrack = grooveTrack()
  playback.setPlayPosition(Song.currentTrackId, range.first, Song.currentVoiceId, 0)
  playback.start()
  return true
}

/** The range selection and the loop it makes, to be put back. */
function rememberRange(): () => void {
  const range = orderedRange()
  return () => {
    const { trackId, blockId, voiceId, beatId } = selectionState.cursor
    clearRange()
    if (range) {
      const [from, to] = range
      startRange(from.trackId, from.blockId, from.voiceId, from.beatId)
      extendRange(to.trackId, to.blockId, to.voiceId, to.beatId)
      applyRangeAsLoop()
    }
    playback.setPlayPosition(trackId, blockId, voiceId, beatId)
  }
}
