import type { MeasureMetaInfo } from '../../types/song'

/** The section colours in tokens.css: `--section-1` … `--section-8`, white text on each. */
const COLORS = 8

/** Sections every song has keep their colour from song to song. */
const USUAL: [RegExp, number][] = [
  [/^(intro|start|opening)/, 1],
  [/^(verse|strophe|a$)/, 2],
  [/^(pre|build|bridge|b$)/, 3],
  [/^(chorus|refrain|hook)/, 4],
  [/^(solo|lead)/, 5],
  [/^(riff|main|theme)/, 6],
  [/^(break|interlude|middle)/, 7],
  [/^(outro|end|coda|final)/, 8],
]

/**
 * A section's colour by its name, so that it keeps it wherever it goes and equal sections look
 * alike ("Verse 1" and "verse 2" too).
 */
export function sectionColor(name: string): string {
  const key = name
    .toLowerCase()
    .replace(/[\s\d.:()-]+$/, '')
    .trim()
  const usual = USUAL.find(([pattern]) => pattern.test(key))
  if (usual) return `var(--section-${usual[1]})`
  let hash = 7
  for (const char of key) hash = (hash * 31 + char.charCodeAt(0)) % 9973
  return `var(--section-${(hash % COLORS) + 1})`
}

/** The block's colours: the marker's own colour when someone chose one (the default is red). */
export function sectionStyle(
  name: string,
  color: NonNullable<MeasureMetaInfo['marker']>['color'] | undefined,
): { '--section': string; '--section-text': string } {
  const { red = 255, green = 0, blue = 0 } = color ?? {}
  if (red === 255 && green === 0 && blue === 0)
    return { '--section': sectionColor(name), '--section-text': 'var(--gray-0)' }
  return {
    '--section': `rgb(${red}, ${green}, ${blue})`,
    '--section-text': darkTextReadsBetter(red, green, blue) ? 'var(--gray-1000)' : 'var(--gray-0)',
  }
}

/** Black on the colour has more contrast than white (WCAG luminance above 0.179). */
function darkTextReadsBetter(red: number, green: number, blue: number): boolean {
  const channel = (value: number) => {
    const c = value / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * channel(red) + 0.7152 * channel(green) + 0.0722 * channel(blue) > 0.179
}
