import type { DrumBar } from '../../data/grooves/bars'
import { type Groove, grooveMeters, type MeterName } from '../../data/grooves/format'
import {
  type BarRole,
  type DrumSource,
  type FillOptions,
  grooveSource,
  planDrums,
  planRoles,
  type SongBar,
} from '../../data/grooves/plan'
import type { LoopBar } from './preview'

/** What the Grooves dialog lists: library grooves, drums written for a riff, grooves kept by the user. */
export interface DrumOffer {
  id: string
  name: string
  /** "Rock · 112 BPM" */
  detail: string
  about: string
  source: DrumSource
  /** Time signatures it can play, its own first; null: any. */
  meters: readonly MeterName[] | null
  /** Its bars belong to certain bars of the song (drums for a riff), so a loop takes them from there. */
  followsSong: boolean
}

export function grooveOffer(groove: Groove): DrumOffer {
  return {
    id: groove.id,
    name: groove.name,
    detail: `${groove.genre} · ${groove.tempo} BPM`,
    about: groove.about,
    source: grooveSource(groove),
    meters: grooveMeters(groove),
    followsSong: false,
  }
}

export const canPlay = (offer: DrumOffer, meter: MeterName) =>
  offer.meters == null || offer.meters.includes(meter)

export interface PreviewBar extends LoopBar {
  role: BarRole
}

/**
 * The bars that stand for the whole in the dialog and loop when it plays alone: one phrase with
 * its fills, in the song's time signature and tempo (or the groove's own, when it has no bar for
 * that). Drums for a riff show the first bars they are written for.
 */
export function previewBars(
  offer: DrumOffer,
  songBars: readonly SongBar[],
  options: FillOptions,
): PreviewBar[] {
  const count = options.fillEvery === 8 ? 8 : 4
  const first = songBars[0]
  const meter = first && canPlay(offer, first.meter) ? first.meter : (offer.meters?.[0] ?? '4/4')
  const bars = offer.followsSong
    ? songBars.slice(0, count)
    : Array.from({ length: count }, () => ({ meter, bpm: first?.bpm ?? 120, sectionStart: false }))
  const roles = planRoles(bars, options)
  return planDrums(offer.source, bars, options).map((bar: DrumBar | null, i) => ({
    bar,
    meter: bars[i].meter,
    bpm: bars[i].bpm,
    role: roles[i].role,
  }))
}
