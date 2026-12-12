import { noteNameOf } from '../../utils/songTranspose'

/**
 * Tunings the Arrange dialog offers (audit Big win 40), by string count, lowest string first,
 * as MIDI pitches (standard guitar: E2 = 40).
 */

export interface TuningPreset {
  key: string
  label: string
  tuning: number[]
}

const NAMED: Record<number, [string, number[]][]> = {
  6: [
    ['Standard', [40, 45, 50, 55, 59, 64]],
    ['Drop D', [38, 45, 50, 55, 59, 64]],
    ['Half a step down (Eb)', [39, 44, 49, 54, 58, 63]],
    ['A whole step down (D standard)', [38, 43, 48, 53, 57, 62]],
    ['Drop C', [36, 43, 48, 53, 57, 62]],
    ['Open G', [38, 43, 50, 55, 59, 62]],
    ['Open D', [38, 45, 50, 54, 57, 62]],
    ['Open E', [40, 47, 52, 56, 59, 64]],
    ['DADGAD', [38, 45, 50, 55, 57, 62]],
  ],
  7: [
    ['Standard (low B)', [35, 40, 45, 50, 55, 59, 64]],
    ['Drop A', [33, 40, 45, 50, 55, 59, 64]],
    ['Half a step down', [34, 39, 44, 49, 54, 58, 63]],
  ],
  4: [
    ['Standard bass', [28, 33, 38, 43]],
    ['Drop D bass', [26, 33, 38, 43]],
    ['Half a step down', [27, 32, 37, 42]],
  ],
  5: [
    ['Standard bass (low B)', [23, 28, 33, 38, 43]],
    ['Half a step down', [22, 27, 32, 37, 42]],
  ],
}

/** "E A D G B E", highest string last as guitarists say it. */
export function stringNames(tuning: readonly number[]): string {
  // Flats read better for the lowered tunings (Eb, Bb), as on tuners.
  return tuning.map((pitch) => noteNameOf(pitch, true)).join(' ')
}

/** "Drop D (D A D G B E), capo 2" or the string names for a tuning without a name. */
export function tuningName(tuning: readonly number[], capo: number): string {
  const named = (NAMED[tuning.length] ?? []).find(([, pitches]) => pitches.join() === tuning.join())
  const strings = stringNames(tuning)
  const name = named ? `${named[0]} (${strings})` : strings
  return capo > 0 ? `${name}, capo ${capo}` : name
}

/** The track's tuning first, then the named tunings for its string count. */
export function tuningPresets(current: readonly number[]): TuningPreset[] {
  const presets: TuningPreset[] = [
    { key: 'current', label: `As now: ${tuningName(current, 0)}`, tuning: [...current] },
  ]
  for (const [label, tuning] of NAMED[current.length] ?? []) {
    if (tuning.join() === current.join()) continue
    presets.push({ key: label, label: `${label} (${stringNames(tuning)})`, tuning })
  }
  if (NAMED[current.length] == null) {
    presets.push(
      { key: 'down1', label: 'Every string half a step down', tuning: current.map((pitch) => pitch - 1) },
      { key: 'up1', label: 'Every string half a step up', tuning: current.map((pitch) => pitch + 1) },
    )
  }
  return presets
}
