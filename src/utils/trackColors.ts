import Settings from '../stores/settingsState'
import type { Track } from '../types/song'

const PALETTE = '#F8B195 #F67280 #C06C84 #6C5B7B #355C7D #99B898 #FECEAB #FF847C #E84A5F #2A363B'.split(' ')

/** The colour of a track's row stripe and its filled bars in the sequencer: the palette, or its own. */
export function trackColor(track: Pick<Track, 'color'> | undefined, trackId: number): string {
  const color = track?.color
  if (Settings.sequencerTrackColor && color) return `rgb(${color.red}, ${color.green}, ${color.blue})`
  return PALETTE[trackId % PALETTE.length]
}
