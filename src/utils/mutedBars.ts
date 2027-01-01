import type { Track } from '../types/song'

/**
 * Bars a track is silent in (Big win 53: "mute the bass in the intro"): `track.mutedBars`,
 * sorted, absent when there are none. The notes stay; playback and the audio and video export
 * leave them out.
 */
type Muted = Pick<Track, 'mutedBars'>

export const isBarMuted = (track: Muted | undefined, bar: number): boolean =>
  track?.mutedBars?.includes(bar) ?? false

export function setMutedBars(track: Muted, bars: Iterable<number>): void {
  const sorted = [...new Set(bars)].sort((a, b) => a - b)
  if (sorted.length > 0) track.mutedBars = sorted
  else delete track.mutedBars
}

/** Bars were inserted in front of `from` (`delta` > 0), or the ones before it removed (< 0). */
export function shiftMutedBars(track: Muted, from: number, delta: number): void {
  if (track.mutedBars == null) return
  const muted = track.mutedBars.flatMap((bar) => {
    if (bar < from) return bar < from + delta || delta > 0 ? [bar] : []
    return [bar + delta]
  })
  // in the middle of muted bars the new ones are muted too
  if (isBarMuted(track, from - 1) && isBarMuted(track, from))
    for (let bar = from; bar < from + delta; bar += 1) muted.push(bar)
  setMutedBars(track, muted)
}
