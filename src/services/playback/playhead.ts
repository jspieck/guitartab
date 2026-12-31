import Song, { type Note } from '../../stores/song'
import { advanceBeatClock, resetBeatClock } from '../../stores/beatClockState'
import Settings from '../../stores/settingsState'
import { setSequencerIndicator } from '../../stores/sequencerState'
import { showPlaybackBeat } from '../../stores/soundingNotesState'
import { tabLayout } from '../../stores/tabLayoutState'
import { audioGraph } from '../audio/audioGraph'
import * as navigationController from '../editor/navigationController'
import { publishPlaybackPosition } from '../../stores/playbackTransportState'
import * as playbackController from '../editor/playbackController'
import { startPosition } from './startPosition'

/**
 * The animation loop while playing: when a scheduled beat of the shown track and voice
 * starts sounding on the audio clock, it publishes the position, lights the piano/guitar,
 * moves the sequencer marker, scrolls to the beat's row and glides the playhead to the next
 * beat. Runs every animation frame from `start()` until playback stops.
 */

interface QueuedBeat {
  notes: (Note | null)[]
  time: number
  block: number
  voiceId: number
  beat: number
  nextBlock: number
  nextBeat: number
  nextTime: number
}

type PlayheadMove =
  | { type: 'ToBeat'; params: [number, number, number, number, number] }
  | { type: 'ToPosition'; params: [number, number, number, number, number, number, number, number] }

/** How much longer than the beat the glide to the next one takes (it is cut off by the next beat). */
const GLIDE_FACTOR = 1.2

class Playhead {
  /** beats of the shown voice, in the order they will sound */
  private readonly queue: QueuedBeat[] = []

  private readonly moves: PlayheadMove[] = []

  /** bar and beat sounding now (-1 before the first) */
  block = -1

  beat = 0

  private lastRow = -1

  private trackChanged = false

  /** The running animation loop; 0 when it has ended. */
  private loop = 0

  private loops = 0

  /**
   * After a track switch while playing: where the song is now. Until the first beat of the new
   * track is reached, the playhead is put there every frame (its beats already scheduled were
   * queued for the old track, and its rows may still be laid out).
   */
  private followPosition: (() => { blockId: number; positionInBlock: number }) | null = null

  queueBeat(entry: QueuedBeat): void {
    this.queue.push(entry)
  }

  clearQueue(): void {
    this.queue.length = 0
  }

  /** Drops the beats queued to start at `time` or later (they are scheduled again). */
  dropQueuedFrom(time: number): void {
    const keep = this.queue.findIndex((entry) => entry.time >= time)
    if (keep !== -1) this.queue.length = keep
  }

  /** After a jump: drop what was queued and put the playhead on a beat. */
  jumpTo(trackId: number, blockId: number, voiceId: number, beatId: number): void {
    this.moves.length = 0
    this.moves.push({ type: 'ToBeat', params: [trackId, blockId, voiceId, beatId, 0] })
  }

  /** The shown track changed: drop the old track's beats and moves at once (not next frame,
   * or beats the scheduler queues for the new track in between would be lost too). */
  followTrackChange(position: () => { blockId: number; positionInBlock: number }): void {
    this.queue.length = 0
    this.moves.length = 0
    this.beat = 0
    this.trackChanged = true
    this.followPosition = Settings.songPlaying ? position : null
    playbackController.setJumped()
  }

  reset(): void {
    this.lastRow = -1
    this.block = -1
    this.trackChanged = false
    this.followPosition = null
  }

  /** Shows a bar as the playing one (a click in the sequencer). */
  showBar(blockId: number): void {
    this.queue.length = 0
    this.block = blockId
    publishPlaybackPosition(blockId, this.beat, startPosition.positionInBlock)
  }

  start(): void {
    // Paused and started again in a hidden page (lock screen): no frame came to end the old loop.
    if (this.loop !== 0) {
      this.reset()
      this.queue.length = 0
    }
    this.loop = ++this.loops
    this.frame(this.loop)
  }

  /** Moves on to the beat sounding at `now`; the last one reached. */
  private reachBeats(now: number): QueuedBeat | null {
    let reached: QueuedBeat | null = null
    while (this.queue.length > 0 && this.queue[0].time < now) {
      reached = this.queue.shift()!
      this.block = reached.block
      this.beat = reached.beat
    }
    return reached
  }

  /** A hidden page gets no animation frames: `block` and `beat` are brought up to date here. */
  catchUp(): void {
    this.reachBeats(audioGraph.getCurrentTime())
  }

  private frame(loop: number): void {
    if (loop !== this.loop) return
    if (!Settings.songPlaying) {
      this.loop = 0
      this.reset()
      this.queue.length = 0
      resetBeatClock()
      return
    }
    const now = audioGraph.getCurrentTime()
    advanceBeatClock(now)
    const reached = this.reachBeats(now)
    // before the first beat (count-in, just after a switch) `block` is -1: off the grid
    if (this.block >= 0) setSequencerIndicator(Song.currentTrackId, this.block)
    if (reached != null && this.showBeat(reached)) this.followPosition = null
    if (this.followPosition != null) this.showSongPosition(this.followPosition())
    else this.moveNext()
    // Keep going even when a beat could not be shown: after a track switch the new track's
    // rows may not be laid out yet, and stopping here left playback without a playhead.
    window.requestAnimationFrame(() => this.frame(loop))
  }

  /** A beat started sounding; false when its row has no layout (yet), so nothing moved. */
  private showBeat(reached: QueuedBeat): boolean {
    const trackId = Song.currentTrackId
    const { voiceId } = reached
    publishPlaybackPosition(this.block, this.beat, startPosition.positionInBlock)
    const track = Song.tracks[trackId]
    showPlaybackBeat(reached.notes, track.strings, track.capo)

    const row = tabLayout.blockToRow?.[trackId]?.[voiceId]?.[this.block]
    if (!row) return false
    if (this.lastRow !== row.rowId || this.trackChanged) {
      if (Settings.scrollingEnabled)
        navigationController.scrollToSvgPos(trackId, voiceId, row.rowId, this.block)
      this.lastRow = row.rowId
      this.trackChanged = false
    }
    const glideTime = (reached.nextTime - audioGraph.getCurrentTime()) * 1000
    // after a jump, first put the playhead on the beat (once), then glide from there
    if (playbackController.hasBeenJumped() && this.moves[this.moves.length - 1]?.type !== 'ToBeat') {
      this.moves.push({ type: 'ToBeat', params: [trackId, this.block, Song.currentVoiceId, this.beat, 0] })
    }
    this.moves.push({
      type: 'ToPosition',
      params: [
        trackId,
        reached.nextBlock,
        voiceId,
        reached.nextBeat,
        glideTime,
        GLIDE_FACTOR,
        this.block,
        this.beat,
      ],
    })
    return true
  }

  /** Puts the playhead where the song is (whole notes into a bar), without a glide. */
  private showSongPosition({ blockId, positionInBlock }: { blockId: number; positionInBlock: number }): void {
    if (blockId < 0) return
    playbackController.movePlayBackBarToPosInBlock(
      Song.currentTrackId,
      blockId,
      Song.currentVoiceId,
      positionInBlock * 64,
      0,
    )
  }

  /** One playhead move per frame. */
  private moveNext(): void {
    const move = this.moves.shift()
    if (move == null) return
    if (move.type === 'ToBeat') playbackController.movePlayBackBarToBeat(...move.params)
    else playbackController.movePlayBackBarToPosition(...move.params)
  }
}

export type { Playhead }

export const playhead = new Playhead()
