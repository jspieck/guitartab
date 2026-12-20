import { toRaw } from 'vue'
import Song from '../../stores/song'
import { loadBuiltSong } from '../songImport'
import { warnImport } from '../importWarnings'
import { builtInVoicing } from '../jam/voicings'
import type { GpifSong } from '../import/songData'
import { sheetFromSong } from './sheetFromSong'
import { buildSongFromSheet, readableChord } from './songFromSheet'
import { buildSheetPdf, type SheetDiagram } from './sheetPdf'
import { chordsOverLyrics, parseChordSheet, writeChordPro, type ChordSheet } from './sheetModel'

/**
 * Chord sheets in the app (audit Big win 41): the current song's sheet, opening pasted
 * text or a .cho/.txt file as a song, ChordPro and PDF downloads, printing. The lazy
 * `chord-sheet` chunk; the song sheet dialog and the import path load it.
 */

export { parseChordSheet, writeChordPro }
export type { ChordSheet, SheetDiagram }

/** The song's own chord diagrams by name (frets lowest string first). */
function songDiagrams(): Map<string, number[]> {
  const diagrams = new Map<string, number[]>()
  for (const bars of toRaw(Song.measures))
    for (const voices of bars)
      for (const beats of voices)
        for (const beat of beats) {
          const chord = beat?.chord
          if (chord?.name && !diagrams.has(chord.name) && chord.frets.some((fret) => fret >= 0)) {
            // Chord frets are stored highest string first.
            diagrams.set(
              chord.name,
              [...chord.frets].reverse().map((fret) => (fret == null ? -1 : fret)),
            )
          }
        }
  return diagrams
}

export interface SongSheet {
  sheet: ChordSheet
  /** The song's diagrams, used for the names as written (before transposing). */
  diagrams: Map<string, number[]>
}

/** The sheet of the open song (chords and lyrics of the edited track when it has them). */
export function currentSongSheet(): SongSheet {
  const description = toRaw(Song.songDescription)
  const title = description.title === '[Title]' ? '' : description.title
  const sheet = sheetFromSong(
    {
      measures: toRaw(Song.measures),
      measureMeta: toRaw(Song.measureMeta),
      tracks: toRaw(Song.tracks),
      title,
      subtitle: description.subtitle ?? '',
      artist: description.artist ?? '',
      bpm: Song.bpm,
    },
    { preferTrack: Song.currentTrackId },
  )
  return { sheet, diagrams: songDiagrams() }
}

/** A diagram for a chord: the song's own, else the built-in shape, else none (name only). */
export function diagramFor(name: string, own: Map<string, number[]>): SheetDiagram {
  const frets = own.get(name)
  if (frets != null) return { name, frets }
  const parsed = readableChord(name)
  return { name, frets: parsed ? builtInVoicing(parsed) : [] }
}

/** Text bytes as UTF-8, or Windows-1252 when they aren't valid UTF-8 (old .txt sheets). */
export function decodeSheetText(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/^\uFEFF/, '')
  } catch {
    return new TextDecoder('windows-1252').decode(bytes)
  }
}

/** The song for chord sheet text; what was skipped is counted for the import banner. */
export function songFromSheetText(text: string): GpifSong {
  const warnings: string[] = []
  const sheet = parseChordSheet(text, warnings)
  if (warnings.length > 0) warnImport('skippedSheetParts', warnings.length)
  return buildSongFromSheet(sheet)
}

/** The import path's reader for .cho/.chopro/.txt files. */
export function songFromSheetBytes(bytes: Uint8Array): GpifSong {
  return songFromSheetText(decodeSheetText(bytes))
}

/** Opens pasted text as a new song (throws when it has no chords or lyrics). */
export function openSheetText(text: string): void {
  loadBuiltSong(songFromSheetText(text))
}

function fileBase(sheet: ChordSheet): string {
  const title = sheet.title.replace(/[\\/:*?"<>|]+/g, '').trim()
  return title || 'song-sheet'
}

function download(data: BlobPart, fileName: string, type: string): void {
  const url = URL.createObjectURL(new Blob([data], { type }))
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

export function downloadChordPro(sheet: ChordSheet): void {
  download(writeChordPro(sheet), `${fileBase(sheet)}.cho`, 'text/plain;charset=utf-8')
}

/** The open song's sheet as ChordPro (File → Save as). */
export function downloadSongAsChordPro(): void {
  downloadChordPro(currentSongSheet().sheet)
}

export function downloadSheetPdf(sheet: ChordSheet, diagrams: SheetDiagram[], info: string): void {
  const pdf = buildSheetPdf(sheet, { diagrams, info })
  download(pdf.slice().buffer, `${fileBase(sheet)}.pdf`, 'application/pdf')
}

function element(tag: string, className: string, text?: string): HTMLElement {
  const node = document.createElement(tag)
  node.className = className
  if (text != null) node.textContent = text
  return node
}

/** The sheet as print DOM: lyrics with chords over them in a monospaced font; the browser paginates. */
export function buildSheetPrintView(sheet: ChordSheet, info: string, diagramsSvg: string): HTMLElement {
  const view = element('div', 'song-sheet-print')
  view.id = 'printView'
  view.appendChild(element('h1', 'song-sheet-print__title', sheet.title || 'Untitled'))
  const byline = [sheet.subtitle, sheet.artist].filter(Boolean).join(' · ')
  if (byline) view.appendChild(element('p', 'song-sheet-print__byline', byline))
  if (info) view.appendChild(element('p', 'song-sheet-print__info', info))
  if (diagramsSvg) {
    const diagrams = element('div', 'song-sheet-print__diagrams')
    // Markup the sheet dialog rendered itself (no user HTML: names are text nodes there).
    diagrams.innerHTML = diagramsSvg
    view.appendChild(diagrams)
  }
  for (const section of sheet.sections) {
    const block = element('section', `song-sheet-print__section is-${section.kind}`)
    if (section.label) block.appendChild(element('h2', 'song-sheet-print__label', section.label))
    for (const line of section.lines) {
      if (line.kind === 'comment') {
        block.appendChild(element('p', 'song-sheet-print__comment', line.text))
        continue
      }
      const { chords, lyrics } = chordsOverLyrics(line.segments)
      const pre = element('pre', 'song-sheet-print__line')
      if (chords.trim()) pre.appendChild(element('b', 'song-sheet-print__chords', `${chords}\n`))
      if (lyrics.trim()) pre.appendChild(document.createTextNode(lyrics))
      block.appendChild(pre)
    }
    view.appendChild(block)
  }
  return view
}

/** The browser's print dialog with the sheet (also "Save as PDF"), always on white paper. */
export async function printSheet(sheet: ChordSheet, info: string, diagramsSvg: string): Promise<void> {
  const [{ applyTheme }, { default: Settings }] = await Promise.all([
    import('../theme'),
    import('../../stores/settingsState'),
  ])
  document.getElementById('printView')?.remove()
  const view = buildSheetPrintView(sheet, info, diagramsSvg)
  document.body.appendChild(view)
  document.body.classList.add('printing')
  applyTheme(false)
  const cleanUp = () => {
    view.remove()
    document.body.classList.remove('printing')
    applyTheme(Settings.darkMode)
    window.removeEventListener('afterprint', cleanUp)
  }
  window.addEventListener('afterprint', cleanUp)
  window.print()
}
