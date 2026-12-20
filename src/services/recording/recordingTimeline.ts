/**
 * What the recording's player has been told to play, and what it must be told next so it
 * stays with the song clock (Big win 27). Pure: the scheduler reports where the clock is
 * (and which bars start within its look-ahead), the timeline answers with commands for the
 * worklet. A command says "from audio time t, play the recording from position p at speed r";
 * between commands the recording runs on by itself.
 *
 * - Nothing playing, the clock somewhere else (a jump, a cursor click while playing) or
 *   another speed: play from the clock's position now.
 * - A bar ahead that doesn't follow on in the recording (the loop jumps back, a repeat the
 *   recording doesn't hold): play from its position at its start time, sample-exact.
 */

export interface TimelineCommand {
  /** audio clock (seconds) */
  time: number
  /** seconds into the recording */
  position: number
  /** recording seconds per audio second (the practice speed) */
  rate: number
}

export type TimelineAction = { kind: 'clear'; time: number } | ({ kind: 'play' } & TimelineCommand)

/** The clock's position now in recording seconds; the speed; bars starting ahead. */
export interface ClockAt {
  time: number
  position: number
  rate: number
}

/** Off by more than this (seconds), the recording starts again from the clock's position. */
export const RESYNC_SECONDS = 0.03
/** A bar starting further than this from where the recording will be is a jump. */
export const JUMP_SECONDS = 0.004

export class RecordingTimeline {
  /** the commands in effect, in time order */
  private commands: TimelineCommand[] = []

  /** The command playing at `time` (the last one at or before it). */
  private activeAt(time: number): TimelineCommand | null {
    let active: TimelineCommand | null = null
    for (const command of this.commands) {
      if (command.time <= time + 1e-6) active = command
      else break
    }
    return active
  }

  /** Where the recording will be at `time`, as told so far (null: not playing). */
  positionAt(time: number): number | null {
    const active = this.activeAt(time)
    return active == null ? null : active.position + (time - active.time) * active.rate
  }

  get playing(): boolean {
    return this.commands.length > 0
  }

  follow(now: ClockAt, ahead: readonly ClockAt[]): TimelineAction[] {
    const actions: TimelineAction[] = []
    const active = this.activeAt(now.time)
    const expected = this.positionAt(now.time)
    if (
      active == null ||
      expected == null ||
      Math.abs(expected - now.position) > RESYNC_SECONDS ||
      active.rate !== now.rate
    ) {
      actions.push(...this.replaceFrom({ time: now.time, position: now.position, rate: now.rate }))
    }
    for (const bar of ahead) {
      const there = this.positionAt(bar.time)
      if (there == null || Math.abs(there - bar.position) > JUMP_SECONDS) {
        actions.push(...this.replaceFrom({ time: bar.time, position: bar.position, rate: now.rate }))
      }
    }
    // older commands than the one playing now are done
    const current = this.commands.indexOf(this.activeAt(now.time) as TimelineCommand)
    if (current > 0) this.commands.splice(0, current)
    return actions
  }

  /** Stopped: nothing plays until the clock is followed again. */
  stop(): void {
    this.commands = []
  }

  /** Drops what was planned from `command.time` on and plays from there instead. */
  private replaceFrom(command: TimelineCommand): TimelineAction[] {
    this.commands = this.commands.filter((planned) => planned.time < command.time - 1e-6)
    this.commands.push(command)
    return [
      { kind: 'clear', time: command.time },
      { kind: 'play', ...command },
    ]
  }
}
