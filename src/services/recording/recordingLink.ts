import type { RecordingLink } from '../../stores/recordingState'
import type { TimeAnchor } from '../../utils/audioTimeMap'

/**
 * A song's recording link as read from a .gt file or the browser's memory (Big win 27),
 * checked in the lazy chunk: the startup code only carries it along.
 */

/** A link from a file or the browser's memory; null for anything that isn't one. */
export function validLink(value: unknown): RecordingLink | null {
  if (value == null || typeof value !== 'object') return null
  const link = value as Partial<RecordingLink>
  if (typeof link.name !== 'string' || typeof link.hash !== 'string' || !/^[0-9a-f]{64}$/.test(link.hash))
    return null
  const anchors = Array.isArray(link.anchors)
    ? link.anchors.filter(
        (anchor): anchor is TimeAnchor =>
          Array.isArray(anchor) && Number.isInteger(anchor[0]) && Number.isFinite(anchor[1]),
      )
    : []
  const level = (value: unknown, fallback: number) =>
    typeof value === 'number' && value >= 0 && value <= 1 ? value : fallback
  return {
    name: link.name,
    hash: link.hash,
    size: Number(link.size) || 0,
    duration: Number(link.duration) || 0,
    anchors: anchors.length > 0 ? anchors.map(([index, at]) => [index, at] as const) : [[0, 0]],
    volume: level(link.volume, 1),
    songVolume: level(link.songVolume, 0.5),
    enabled: link.enabled !== false,
    muted: link.muted === true,
    solo: link.solo === true,
  }
}

/**
 * How loud the recording and the song's tracks play together. Mute and solo work as on the
 * tracks, over both: once anything is soloed, only what is soloed sounds.
 */
export function mixLevels(
  link: Pick<RecordingLink, 'volume' | 'songVolume' | 'muted' | 'solo'>,
  trackSoloed: boolean,
): { recording: number; song: number } {
  const recordingHeard = !link.muted && (link.solo || !trackSoloed)
  const songHeard = trackSoloed || !link.solo
  return { recording: recordingHeard ? link.volume : 0, song: songHeard ? link.songVolume : 0 }
}
