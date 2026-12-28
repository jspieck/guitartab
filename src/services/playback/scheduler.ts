import Song, { type Interval } from '../../stores/song'
import { getPlaybackRate, practiceState, setPlaybackRate } from '../../stores/practiceState'
import Settings, { EPSILON } from '../../stores/settingsState'
import { clearPlaybackNotes } from '../../stores/soundingNotesState'
import Duration from '../../utils/duration'
import { audioGraph } from '../audio/audioGraph'
import { drawMeters } from '../audio/meters'
import { metronome } from '../audio/metronome'
import { dropBeatPulsesFrom, queueBeatPulse, resetBeatClock } from '../../stores/beatClockState'
import { listeningHooks } from '../../stores/listeningMarksState'
import { recordingHooks, type ClockBar, type RecordingClock } from '../../stores/recordingState'
import { samplePlayer } from '../audio/samplePlayer'
import {
  publishPlaybackPosition,
  publishPlaybackUiStarted,
  publishPlaybackUiStopped,
} from '../../stores/playbackTransportState'
import * as playbackController from '../editor/playbackController'
import { currentLoopInterval } from '../editor/rangeSelection'
import liveInput from '../midi/liveInput'
import {
  didCrossLoopBoundary,
  getEffectiveBlockLengthForLoop,
  shouldTruncateNoteAtLoopEnd,
} from '../playbackLoopController'
import { computeCountIn, getBarBeatPositions, nextTrainerRate } from '../practiceTiming'
import { notePlayback, type BeatRef } from './notePlayback'
import { startOfPlayOrder } from './playOrder'
import { playhead } from './playhead'
import {
  BarSequence,
  barLength,
  beatsFromPosition,
  firstBeatOfLoop,
  nextBeatFrom,
  ticksBefore,
  type NextBeat,
} from './songCursor'
import { setStartPosition, startPosition } from './startPosition'
import { spw, wps } from './tempo'
import { createTimerWorker } from './timerWorker'

/**
 * The playback clock. A worker ticks `tick()` every 25 ms; each tick advances the song clock
 * (whole notes) by the audio time that passed (at the bar's tempo and the practice speed),
 * moves on to the next bar of the bar sequence when the bar is over, and schedules every
 * beat (each track and voice) and metronome click that starts within `scheduleAhead`
 * seconds, on the AudioContext clock. Also: count-in, the speed trainer (one step per loop
 * pass), jumps, and the periodic flush of MIDI recording. When the practice speed changes
 * (the speed menu or a trainer step), what was queued ahead is taken back and scheduled
 * again at the new speed, so the change is heard at once instead of 0.4 s later.
 *
 * With a recording driving the clock (Big win 27, `recordingHooks.clock`) each bar plays at
 * the tempo the recording's time map gives it, and every tick tells the recording where the
 * clock is and which bars start ahead, so it follows (loops, jumps, speed changes).
 */

const TICK_MS = 25
/** Lead time before the first count-in click / first note, so nothing is scheduled in the past. */
const START_LEAD_SECONDS = 0.05
/** Bars the sequence is filled ahead. */
const SEQUENCE_AHEAD = 10
/** Recorded MIDI notes are written into the song this often (whole notes). */
const RECORDING_FLUSH = 1 / 32

class PlaybackScheduler {
  readonly sequence = new BarSequence()

  /** seconds of audio scheduled ahead of the clock */
  scheduleAhead = 0.4

  timerWorker: Worker = createTimerWorker()

  /** Audio time at which playback (after an optional count-in) begins. */
  playStartAudioTime = 0

  /** song clock: whole notes since playback started (or since the last jump) */
  private songTime = 0

  /** whole notes into the bar playing now */
  private timeInBar = 0

  /** index of the playing bar in the bar sequence */
  private barIndex = 0

  /** the bar playing now */
  private currentBar = 0

  /** per track and voice: the next beat to schedule (null: none left in the loop) */
  private nextBeats: (NextBeat | null)[][] = []

  private lastAudioTime = 0

  /** last metronome click scheduled, as `sequenceIndex * 64 + beat` */
  private lastClickKey = -1

  /** clicks scheduled ahead and not sounded yet: taken back on a speed change */
  private pendingClicks: { key: number; time: number; oscillator: OscillatorNode | undefined }[] = []

  /** the practice speed the queued beats were scheduled at */
  private scheduledRate = 1

  /** tempo of the bar playing now: the song's, or the recording's when one drives the clock */
  private bpm = 120

  private nextRecordingFlush = 0

  init(): void {
    this.timerWorker.onmessage = (event) => {
      if (event.data === 'tick') this.tick()
    }
    this.timerWorker.postMessage({ interval: TICK_MS })
  }

  /** The bar of the next beat to schedule while playing (the cursor's bar otherwise is the caller's). */
  scheduledBar(): number {
    return this.sequence.blockAt(this.barIndex)
  }

  /** The bar playing now and how far into it (whole notes): where recorded notes go. */
  songPosition(): { blockId: number; positionInBlock: number } {
    return { blockId: this.currentBar, positionInBlock: this.timeInBar }
  }

  start(): void {
    void audioGraph.ensureContextRunning()
    Settings.songPlaying = true
    drawMeters()

    this.nextBeats = []
    resetBeatClock()
    this.sequence.reset(Song.measureMeta)
    recordingHooks.clock?.begin()
    this.bpm = Song.bpm
    this.lastClickKey = -1
    this.pendingClicks = []
    this.scheduledRate = getPlaybackRate()
    this.playStartAudioTime = audioGraph.getCurrentTime() + START_LEAD_SECONDS
    if (practiceState.countIn) {
      this.playStartAudioTime += this.scheduleCountIn(this.playStartAudioTime + this.countInDuration())
    }
    this.lastAudioTime = this.playStartAudioTime
    this.nextRecordingFlush = 0

    this.barIndex = 0
    this.currentBar = startPosition.block
    this.sequence.set(0, this.currentBar)
    this.precompute(0)
    this.startVoicesAt(startPosition.block, startPosition.positionInBlock)

    if (liveInput.isRecording) liveInput.recordMidi()

    this.timerWorker.postMessage('start')
    playhead.start()

    playbackController.initPlayBackParameters()
    playbackController.movePlayBackBarToPosInBlock(
      Song.currentTrackId,
      startPosition.block,
      Song.currentVoiceId,
      startPosition.positionInBlock,
      0,
    )
    publishPlaybackUiStarted(liveInput.isRecording)
    publishPlaybackPosition(startPosition.block, 0, startPosition.positionInBlock)
  }

  stop(): void {
    Settings.songPlaying = false
    this.timerWorker.postMessage('stop')
    samplePlayer.stopAll()
    recordingHooks.clock?.stop()
    playbackController.hidePlayBackBars()
    clearPlaybackNotes()
    setStartPosition(Song.currentTrackId, 0, Song.currentVoiceId, 0)
    publishPlaybackUiStopped()
  }

  /**
   * Moves playback to `ticks` into a bar (the beat there is `beatId`). While stopped this
   * only restarts the bar sequence there; Play starts from `startPosition`.
   */
  jumpToPosition(blockId: number, ticks: number, beatId: number): void {
    playhead.clearQueue()
    this.songTime = 0
    this.barIndex += 1
    this.currentBar = blockId
    this.sequence.set(this.barIndex, blockId)
    if (Settings.songPlaying) {
      this.precompute(this.barIndex)
      playhead.jumpTo(Song.currentTrackId, blockId, Song.currentVoiceId, beatId)
      this.startVoicesAt(blockId, ticks)
    }
    playbackController.setJumped()
    samplePlayer.stopAll()
    publishPlaybackPosition(blockId, beatId, ticks)
  }

  /** The loop interval changed while playing: continue each voice from the clock's position under the new loop. */
  adaptToLoopChange(loop: Interval | null): void {
    this.precompute(this.barIndex)
    for (let trackId = 0; trackId < Song.tracks.length; trackId += 1) {
      for (let voiceId = 0; voiceId < Song.numVoices; voiceId += 1) {
        samplePlayer.stopVoice(trackId, voiceId)
        this.nextBeats[trackId][voiceId] = nextBeatFrom(
          Song,
          this.sequence,
          trackId,
          voiceId,
          this.sequence.blockAt(this.barIndex),
          this.timeInBar,
          loop,
          this.barIndex,
          this.songTime,
        )
      }
    }
  }

  private precompute(index: number): void {
    this.sequence.precompute(index, SEQUENCE_AHEAD, currentLoopInterval())
  }

  /** Sets the clock to `ticks` into a bar and every voice to its first beat from there. */
  private startVoicesAt(blockId: number, ticks: number): void {
    this.timeInBar = ticks / 64
    this.songTime = this.timeInBar
    const loop = currentLoopInterval()
    this.nextBeats = beatsFromPosition(Song, this.sequence, blockId, ticks, this.barIndex, loop)
  }

  /** How far ahead of the song clock to schedule, in whole notes (`scheduleAhead` at the current tempo). */
  private horizon(): number {
    return this.songTime + this.scheduleAhead * wps(this.bpm)
  }

  /** The recording's tempo for a bar of the sequence; null when no recording drives the clock. */
  private recordingTempo(index: number): number | null {
    return recordingHooks.clock?.tempo(this.sequence.barAt(index)) ?? null
  }

  /** The tempo a bar of the sequence plays at: the recording's, its own, else the tempo now. */
  private tempoAt(index: number, blockId: number): number {
    return this.recordingTempo(index) ?? Song.measureMeta[blockId]?.bpm ?? this.bpm
  }

  /** A bar of the sequence is playing: its tempo, written (as the song's tempo) or the recording's. */
  private enterTempo(index: number, blockId: number): void {
    const recorded = this.recordingTempo(index)
    if (recorded != null) {
      this.bpm = recorded
      return
    }
    const barBpm = Song.measureMeta[blockId]?.bpm
    if (barBpm != null && Song.bpm !== barBpm) Song.setTempo(barBpm)
    this.bpm = Song.bpm
  }

  /** One worker tick. */
  tick(): void {
    // During a count-in the song clock stands still at its start time.
    const currentTime = Math.max(audioGraph.getCurrentTime(), this.playStartAudioTime)
    const currentBar = this.sequence.blockAt(this.barIndex)
    this.enterTempo(this.barIndex, currentBar)
    const loop = currentLoopInterval()
    const passed = (currentTime - this.lastAudioTime) * wps(this.bpm)
    const length = getEffectiveBlockLengthForLoop(currentBar, loop, barLength(Song, currentBar))

    if (this.timeInBar + passed >= length) {
      if (!this.enterNextBar(currentBar, length, currentTime, loop)) return
    } else {
      this.timeInBar += passed
      this.songTime += passed
    }

    if (this.barIndex + 5 > this.sequence.filledUntil) this.precompute(this.barIndex)
    if (getPlaybackRate() !== this.scheduledRate) this.rescheduleAhead(currentTime)
    this.scheduleDueBeats(currentTime)

    // metronome (always while recording MIDI, otherwise when enabled); the beat counter needs the beats too
    if (practiceState.metronome || liveInput.isRecording || practiceState.bigBeat) {
      this.scheduleMetronomeClicks(currentTime)
    }
    if (liveInput.isRecording && this.nextRecordingFlush < this.songTime) {
      this.nextRecordingFlush += RECORDING_FLUSH
      liveInput.writeRecordedNotes()
    }
    const recording = recordingHooks.clock
    if (recording != null) this.followRecording(recording, currentTime, loop)
    this.lastAudioTime = currentTime
  }

  /** Tells the recording where the clock is and which bars start within the look-ahead. */
  private followRecording(recording: RecordingClock, currentTime: number, loop: Interval | null): void {
    const ahead: ClockBar[] = []
    const until = currentTime + this.scheduleAhead
    const currentBar = this.sequence.blockAt(this.barIndex)
    const length = getEffectiveBlockLengthForLoop(currentBar, loop, barLength(Song, currentBar))
    let time = currentTime + (length - this.timeInBar) * spw(this.bpm)
    for (let index = this.barIndex + 1; index <= this.sequence.filledUntil && time < until; index += 1) {
      const blockId = this.sequence.blockAt(index)
      if (Song.measureMeta[blockId] == null) break
      const from = this.loopEntryOffset(index, loop)
      ahead.push({ time, bar: this.sequence.barAt(index), whole: from })
      const barEnd = getEffectiveBlockLengthForLoop(blockId, loop, barLength(Song, blockId))
      time += (barEnd - from) * spw(this.recordingTempo(index) ?? this.bpm)
    }
    const now = { time: currentTime, bar: this.sequence.barAt(this.barIndex), whole: this.timeInBar }
    recording.follow(now, getPlaybackRate(), ahead)
  }

  /** The bar is over: move the clock into the next bar of the sequence. False when the song ended. */
  private enterNextBar(
    currentBar: number,
    length: number,
    currentTime: number,
    loop: Interval | null,
  ): boolean {
    this.barIndex += 1
    // the time up to the bar end runs at the old bar's tempo, the rest at the new one's
    const toBarEnd = (length - this.timeInBar) * spw(this.bpm)
    const intoNewBar = currentTime - this.lastAudioTime - toBarEnd
    const nextBar = this.sequence.blockAt(this.barIndex)
    this.currentBar = nextBar
    const restartsLoop = didCrossLoopBoundary(currentBar, nextBar, loop)
    if (restartsLoop) {
      playbackController.setJumped()
      // (while listening, the trainer steps after a pass is scored: listeningSession.ts)
      if (practiceState.trainer && !listeningHooks.trainer) {
        setPlaybackRate(
          nextTrainerRate(practiceState.playbackRate, practiceState.trainerStep, practiceState.trainerTarget),
        )
      }
      if (loop != null) publishPlaybackPosition(loop.startBlock, loop.startBeat, loop.startRatio * 64)
    }
    if (nextBar >= Song.measures[0].length) {
      this.stop()
      return false
    }
    this.enterTempo(this.barIndex, nextBar)
    this.songTime += length - this.timeInBar + intoNewBar * wps(this.bpm)
    // the loop restarts mid-bar: the bar clock starts at the loop start, not at 0
    this.timeInBar = (restartsLoop ? loop!.startRatio : 0) + intoNewBar * wps(this.bpm)
    return true
  }

  /**
   * The speed changed: takes back the notes, clicks and beat displays queued from now on and
   * sets every voice back to the clock's position, so this tick schedules them again at the
   * new speed. Notes already sounding ring on.
   */
  private rescheduleAhead(currentTime: number): void {
    this.scheduledRate = getPlaybackRate()
    // From a moment just ahead, so a beat exactly at the boundary is either kept or taken back
    // and found again, never both (the clock's float sums land a hair either side of it).
    // (past EPSILON, which the beat search allows for)
    const ahead = 2 * EPSILON
    const from = currentTime + ahead * spw(this.bpm)
    samplePlayer.cancelFrom(from)
    playhead.dropQueuedFrom(from)
    dropBeatPulsesFrom(from)
    const cancelled = this.pendingClicks.filter((click) => click.time >= from)
    for (const click of cancelled) click.oscillator?.disconnect()
    if (cancelled.length > 0) this.lastClickKey = Math.min(...cancelled.map((click) => click.key)) - 1
    this.pendingClicks = this.pendingClicks.filter((click) => click.time < from)
    const loop = currentLoopInterval()
    const blockId = this.sequence.blockAt(this.barIndex)
    for (let trackId = 0; trackId < Song.measures.length; trackId += 1) {
      for (let voiceId = 0; voiceId < Song.numVoices; voiceId += 1) {
        this.nextBeats[trackId][voiceId] = nextBeatFrom(
          Song,
          this.sequence,
          trackId,
          voiceId,
          blockId,
          this.timeInBar + ahead,
          loop,
          this.barIndex,
          this.songTime + ahead,
        )
      }
    }
  }

  /**
   * The beat after `ref` in a voice in playing order, as far as the bar sequence is filled
   * (tie chains follow it). A tie doesn't carry over the loop's jump back.
   */
  private afterInSequence(trackId: number, voiceId: number): (ref: BeatRef) => BeatRef | null {
    return (ref) => {
      const beats = Song.measures[trackId][ref.blockId]?.[voiceId]
      if (beats != null && ref.beatId + 1 < beats.length) return { ...ref, beatId: ref.beatId + 1 }
      const index = ref.sequenceIndex
      if (index == null || index + 1 > this.sequence.filledUntil) return null
      if (currentLoopInterval()?.endBlock === ref.blockId) return null
      const blockId = this.sequence.blockAt(index + 1)
      if (Song.measures[trackId][blockId] == null) return null
      return { blockId, beatId: 0, sequenceIndex: index + 1 }
    }
  }

  /** Schedules every beat that starts before the horizon, voice by voice. */
  private scheduleDueBeats(currentTime: number): void {
    const horizon = this.horizon()
    for (let trackId = 0; trackId < Song.measures.length; trackId += 1) {
      for (let voiceId = 0; voiceId < Song.numVoices; voiceId += 1) {
        let next = this.nextBeats[trackId][voiceId]
        // (each beat in its own bar: one tick can reach into the next bar after a start or jump)
        while (next != null && next.time < horizon && Song.measures[trackId][next.blockId] != null) {
          this.scheduleBeat(trackId, voiceId, next, currentTime)
          next = this.nextBeats[trackId][voiceId]
        }
      }
    }
  }

  /** Schedules a voice's next beat and works out the one after it. */
  private scheduleBeat(trackId: number, voiceId: number, next: NextBeat, currentTime: number): void {
    const { blockId } = next
    let toBeatInBar = Math.max(0, next.time - this.songTime)
    let toBeatInNextBar = 0
    const { beatId } = next
    const currentBar = this.sequence.blockAt(this.barIndex)
    const loop = currentLoopInterval()
    const length = getEffectiveBlockLengthForLoop(currentBar, loop, barLength(Song, currentBar))
    if (length - this.timeInBar < toBeatInBar) {
      toBeatInNextBar = toBeatInBar - (length - this.timeInBar)
      toBeatInBar -= toBeatInNextBar
    }

    // Throws a descriptive error for a missing beat.
    const beat = Song.getBeat({ trackId, blockId, voiceId, beatId })
    const bpmInBar = this.tempoAt(next.sequenceIndex, blockId)
    const ticks = Duration.getDurationOfNote(beat, false)

    let followingTime = next.time + ticks / 64
    // tuplets add up with a small error: snap to the full beat
    if (Math.abs(followingTime - Math.round(followingTime)) < EPSILON)
      followingTime = Math.round(followingTime)
    const duration = (ticks / 64) * spw(bpmInBar)
    const start = currentTime + toBeatInBar * spw(this.bpm) + toBeatInNextBar * spw(bpmInBar)

    // (tuplets at their played length, as the loop ends are measured)
    const ratio = ticksBefore(Song, trackId, blockId, voiceId, beatId) / 64
    let followingBeat = beatId + 1
    let followingBlock = blockId
    let { sequenceIndex } = next
    if (
      followingBeat >= Song.measures[trackId][blockId][voiceId].length ||
      shouldTruncateNoteAtLoopEnd(blockId, ratio, ticks / 64, loop)
    ) {
      followingBeat = 0
      sequenceIndex += 1
      followingBlock = this.sequence.blockAt(sequenceIndex)
      if (loop != null && followingBlock === loop.startBlock) {
        const first = firstBeatOfLoop(Song, this.sequence, trackId, voiceId, loop, sequenceIndex)
        if (first != null) {
          followingBlock = first.blockId
          followingBeat = first.beatId
          sequenceIndex = first.sequenceIndex
          followingTime = next.time + (loop.endRatio - ratio) + first.distanceToNextNote
        } else {
          followingBeat = -1
        }
        if (sequenceIndex + 5 > this.sequence.filledUntil) this.precompute(sequenceIndex)
      }
    }
    const following =
      followingBeat !== -1 ? { blockId: followingBlock, beatId: followingBeat, sequenceIndex } : null
    notePlayback.playBeat(trackId, blockId, voiceId, beatId, duration, start, beat, following, {
      player: samplePlayer,
      secondsPerWhole: spw(this.bpm),
      after: this.afterInSequence(trackId, voiceId),
    })

    if (Song.currentTrackId === trackId && Song.currentVoiceId === voiceId) {
      playhead.queueBeat({
        notes: beat.notes,
        time: start,
        block: blockId,
        voiceId,
        beat: beatId,
        nextBlock: followingBlock,
        nextBeat: followingBeat,
        nextTime: start + duration,
      })
      listeningHooks.beat(blockId, beatId, start, next.sequenceIndex)
    }
    this.nextBeats[trackId][voiceId] =
      followingBeat !== -1
        ? { time: followingTime, blockId: followingBlock, beatId: followingBeat, sequenceIndex }
        : null
  }

  /**
   * Metronome clicks for the current and next bar that fall inside the look-ahead window: one
   * per beat of the bar's meter, accented on beat 1. Bars are followed through the bar
   * sequence, so repeats, loops, meter and tempo changes stay aligned.
   */
  private scheduleMetronomeClicks(currentTime: number): void {
    const loop = currentLoopInterval()
    const horizon = this.horizon()
    /** song time of the bar's position 0 (before the loop start when the loop restarts mid-bar) */
    let barZero = this.songTime - this.timeInBar
    for (let offset = 0; offset < 2 && barZero < horizon; offset += 1) {
      const sequenceIndex = this.barIndex + offset
      const blockId = this.sequence.blockAt(sequenceIndex)
      const meta = Song.measureMeta[blockId]
      if (meta == null) return
      const length = getEffectiveBlockLengthForLoop(blockId, loop, meta.numerator / meta.denominator)
      const skipped = this.loopEntryOffset(sequenceIndex, loop)
      if (offset > 0) barZero -= skipped
      const bpm = offset === 0 ? this.bpm : this.tempoAt(sequenceIndex, blockId)

      const beats = getBarBeatPositions(meta.numerator, meta.denominator, length)
      for (let beat = 0; beat < beats.length; beat += 1) {
        const key = sequenceIndex * 64 + beat
        if (key <= this.lastClickKey || beats[beat] < skipped - EPSILON) continue
        const tickTime = barZero + beats[beat]
        if (tickTime >= horizon) return
        this.lastClickKey = key
        if (tickTime >= this.songTime - EPSILON) {
          const time = currentTime + (tickTime - this.songTime) * spw(bpm)
          let oscillator: OscillatorNode | undefined
          if (practiceState.metronome || liveInput.isRecording)
            oscillator = metronome.playClick(time, beat === 0)
          this.pendingClicks = this.pendingClicks.filter((click) => click.time >= currentTime)
          this.pendingClicks.push({ key, time, oscillator })
          if (practiceState.bigBeat) {
            queueBeatPulse({ time, beat: beat + 1, beats: meta.numerator, blockId, countIn: false })
          }
        }
      }
      barZero += length
    }
  }

  /** After a loop jump a bar is entered at the loop start: how far into it that is (else 0). */
  private loopEntryOffset(sequenceIndex: number, loop: Interval | null): number {
    const restartsLoop =
      loop != null &&
      sequenceIndex > 0 &&
      this.sequence.blockAt(sequenceIndex) === loop.startBlock &&
      this.sequence.blockAt(sequenceIndex - 1) === loop.endBlock
    return restartsLoop ? loop.startRatio : 0
  }

  private countInBar(): { numerator: number; denominator: number; bpm: number } {
    const meta = Song.measureMeta[startPosition.block] ?? Song.measureMeta[0]
    return {
      numerator: meta?.numerator ?? 4,
      denominator: meta?.denominator ?? 4,
      bpm: recordingHooks.clock?.tempo(startOfPlayOrder(startPosition.block)) ?? meta?.bpm ?? Song.bpm,
    }
  }

  private countInDuration(): number {
    const { numerator, denominator, bpm } = this.countInBar()
    return computeCountIn(numerator, denominator, bpm, getPlaybackRate(), 0).duration
  }

  /** Schedules one bar of clicks ending at `startTime`; returns the count-in length in seconds. */
  private scheduleCountIn(startTime: number): number {
    const { numerator, denominator, bpm } = this.countInBar()
    const { clicks, duration } = computeCountIn(numerator, denominator, bpm, getPlaybackRate(), startTime)
    clicks.forEach((click, beat) => {
      metronome.playClick(click.time, click.accent)
      queueBeatPulse({ time: click.time, beat: beat + 1, beats: numerator, blockId: -1, countIn: true })
    })
    return duration
  }
}

export type { PlaybackScheduler }

export const scheduler = new PlaybackScheduler()
