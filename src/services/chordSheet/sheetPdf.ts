import { chordsOverLyrics, type ChordSheet, type SheetSection, type SheetSegment } from './sheetModel'

/**
 * The song sheet as a vector PDF on A4 (audit Big win 41): title, chord diagrams, then the
 * sections with chords over lyrics in Courier (monospaced, so a chord sits over its
 * syllable). Uses the PDF base fonts, so the text stays text (selectable, searchable,
 * small files); characters outside Windows-1252 print as "?". Pure.
 */

export interface SheetDiagram {
  name: string
  /** Frets lowest string first, -1 = not played; empty when unknown. */
  frets: number[]
}

export interface SheetPdfOptions {
  diagrams?: SheetDiagram[]
  /** Lyric size in points (chords use the same). */
  fontSize?: number
  /** Extra line under the title ("Capo 2 · Key of G"). */
  info?: string
}

const PAGE_W = 595.28
const PAGE_H = 841.89
const MARGIN = 48
/** Courier: every glyph is 0.6 em wide. */
const COURIER_ADVANCE = 0.6
const DIAGRAM_W = 40
const DIAGRAM_GAP = 22
const DIAGRAM_H = 78

type Font = 'F1' | 'F2' | 'F3' | 'F4' | 'F5'
const FONTS: Record<Font, string> = {
  F1: 'Helvetica',
  F2: 'Helvetica-Bold',
  F3: 'Courier',
  F4: 'Courier-Bold',
  F5: 'Helvetica-Oblique',
}

const CP1252: Record<string, number> = {
  '€': 0x80,
  '‚': 0x82,
  '„': 0x84,
  '…': 0x85,
  '‘': 0x91,
  '’': 0x92,
  '“': 0x93,
  '”': 0x94,
  '•': 0x95,
  '–': 0x96,
  '—': 0x97,
  '♯': 0x23,
}

/** A PDF string literal in Windows-1252 (the base fonts' WinAnsiEncoding). */
export function pdfString(text: string): string {
  let out = '('
  for (const char of text.replace(/♭/g, 'b')) {
    const code = char.codePointAt(0) ?? 63
    const latin1 = code < 256 && (code < 0x80 || code >= 0xa0)
    const byte = CP1252[char] ?? (latin1 ? code : 63)
    if (byte === 0x28 || byte === 0x29 || byte === 0x5c) out += `\\${String.fromCharCode(byte)}`
    else if (byte < 32 || byte > 126) out += `\\${byte.toString(8).padStart(3, '0')}`
    else out += String.fromCharCode(byte)
  }
  return `${out})`
}

/** Approximate Helvetica width (for centring titles); 0.55 em average is close enough. */
const helveticaWidth = (text: string, size: number) => text.length * size * 0.55

class PageWriter {
  readonly pages: string[] = []
  private ops: string[] = []
  y = PAGE_H - MARGIN

  constructor() {
    this.newPage()
  }

  newPage(): void {
    if (this.ops.length > 0) this.pages.push(this.ops.join('\n'))
    this.ops = []
    this.y = PAGE_H - MARGIN
  }

  /** Starts a new page unless `height` still fits. */
  ensure(height: number): void {
    if (this.y - height < MARGIN) this.newPage()
  }

  text(font: Font, size: number, x: number, y: number, text: string, gray = 0): void {
    if (text === '') return
    this.ops.push(
      `${gray} g BT /${font} ${size} Tf ${x.toFixed(2)} ${y.toFixed(2)} Td ${pdfString(text)} Tj ET`,
    )
  }

  line(x1: number, y1: number, x2: number, y2: number, width: number): void {
    this.ops.push(`${width} w ${x1.toFixed(2)} ${y1.toFixed(2)} m ${x2.toFixed(2)} ${y2.toFixed(2)} l S`)
  }

  dot(x: number, y: number, r: number): void {
    // A circle from four Bézier quarters.
    const k = r * 0.5523
    this.ops.push(
      [
        `${(x + r).toFixed(2)} ${y.toFixed(2)} m`,
        `${(x + r).toFixed(2)} ${(y + k).toFixed(2)} ${(x + k).toFixed(2)} ${(y + r).toFixed(2)} ${x.toFixed(2)} ${(y + r).toFixed(2)} c`,
        `${(x - k).toFixed(2)} ${(y + r).toFixed(2)} ${(x - r).toFixed(2)} ${(y + k).toFixed(2)} ${(x - r).toFixed(2)} ${y.toFixed(2)} c`,
        `${(x - r).toFixed(2)} ${(y - k).toFixed(2)} ${(x - k).toFixed(2)} ${(y - r).toFixed(2)} ${x.toFixed(2)} ${(y - r).toFixed(2)} c`,
        `${(x + k).toFixed(2)} ${(y - r).toFixed(2)} ${(x + r).toFixed(2)} ${(y - k).toFixed(2)} ${(x + r).toFixed(2)} ${y.toFixed(2)} c`,
        'f',
      ].join(' '),
    )
  }

  finish(): string[] {
    this.newPage()
    return this.pages
  }
}

function drawDiagram(page: PageWriter, diagram: SheetDiagram, x: number, top: number): void {
  const spacing = DIAGRAM_W / 5
  const fretH = 11
  page.text('F2', 10, x + DIAGRAM_W / 2 - helveticaWidth(diagram.name, 10) / 2, top - 10, diagram.name)
  if (!diagram.frets.some((fret) => fret >= 0)) return
  const gridTop = top - 24
  const played = diagram.frets.filter((fret) => fret > 0)
  const lowest = played.length > 0 ? Math.min(...played) : 0
  const start = lowest > 4 ? lowest - 1 : 0
  for (let fret = 0; fret <= 4; fret += 1) {
    page.line(
      x,
      gridTop - fret * fretH,
      x + DIAGRAM_W,
      gridTop - fret * fretH,
      fret === 0 && start === 0 ? 2 : 0.5,
    )
  }
  for (let string = 0; string < 6; string += 1) {
    page.line(x + string * spacing, gridTop, x + string * spacing, gridTop - 4 * fretH, 0.5)
  }
  if (start > 0) page.text('F1', 7, x - 12, gridTop - fretH + 2, `${start + 1}`)
  diagram.frets.slice(0, 6).forEach((fret, string) => {
    const sx = x + string * spacing
    if (fret < 0) page.text('F1', 7, sx - 2, gridTop + 3, 'x')
    else if (fret === 0) page.text('F1', 7, sx - 2, gridTop + 3, 'o')
    else page.dot(sx, gridTop - (fret - start - 0.5) * fretH, 3.2)
  })
}

/**
 * Splits a chords-over-lyrics pair into pieces of at most `width` characters, breaking at a
 * space of the lyrics where no chord name is cut.
 */
export function wrapPair(
  chords: string,
  lyrics: string,
  width: number,
): { chords: string; lyrics: string }[] {
  const out: { chords: string; lyrics: string }[] = []
  while (Math.max(chords.length, lyrics.length) > width) {
    let cut = -1
    for (let col = width; col > width / 3; col -= 1) {
      const lyricBreak = col >= lyrics.length || lyrics[col - 1] === ' '
      const cutsChord = (chords[col - 1] ?? ' ') !== ' ' && (chords[col] ?? ' ') !== ' '
      if (lyricBreak && !cutsChord) {
        cut = col
        break
      }
    }
    if (cut < 0) cut = width
    out.push({ chords: chords.slice(0, cut).trimEnd(), lyrics: lyrics.slice(0, cut).trimEnd() })
    const rest = (text: string) => text.slice(cut)
    const lead = Math.min(leadingSpaces(rest(chords)), leadingSpaces(rest(lyrics)))
    chords = rest(chords).slice(lead)
    lyrics = rest(lyrics).slice(lead)
  }
  out.push({ chords, lyrics })
  return out
}

function leadingSpaces(text: string): number {
  return text === '' ? Infinity : text.length - text.trimStart().length
}

function drawHeader(page: PageWriter, sheet: ChordSheet, info: string): void {
  page.text('F2', 20, MARGIN, page.y - 20, sheet.title || 'Untitled')
  page.y -= 28
  const byline = [sheet.subtitle, sheet.artist].filter(Boolean).join(' · ')
  if (byline) {
    page.text('F1', 12, MARGIN, page.y - 12, byline, 0.25)
    page.y -= 18
  }
  if (info) {
    page.text('F1', 10, MARGIN, page.y - 10, info, 0.35)
    page.y -= 16
  }
}

function drawDiagrams(page: PageWriter, diagrams: SheetDiagram[]): void {
  if (diagrams.length === 0) return
  const perRow = Math.max(1, Math.floor((PAGE_W - 2 * MARGIN + DIAGRAM_GAP) / (DIAGRAM_W + DIAGRAM_GAP)))
  page.y -= 8
  for (let i = 0; i < diagrams.length; i += perRow) {
    page.ensure(DIAGRAM_H)
    diagrams.slice(i, i + perRow).forEach((diagram, j) => {
      drawDiagram(page, diagram, MARGIN + 8 + j * (DIAGRAM_W + DIAGRAM_GAP), page.y)
    })
    page.y -= DIAGRAM_H
  }
}

/** Text sizes of the sections. */
interface SectionFont {
  size: number
  lead: number
  columns: number
}

function drawLyricLine(
  page: PageWriter,
  segments: SheetSegment[],
  x: number,
  width: number,
  font: SectionFont,
): void {
  const pair = chordsOverLyrics(segments)
  for (const piece of wrapPair(pair.chords, pair.lyrics, width)) {
    const rows = [
      ['F4', piece.chords, 0.1],
      ['F3', piece.lyrics, 0],
    ].filter(([, text]) => (text as string).trim() !== '') as [Font, string, number][]
    page.ensure(rows.length * font.lead)
    for (const [face, text, gray] of rows) {
      page.text(face, font.size, x, page.y - font.size, text, gray)
      page.y -= font.lead
    }
  }
}

function drawSection(page: PageWriter, section: SheetSection, font: SectionFont): void {
  page.ensure(font.lead * 3)
  page.y -= font.lead * 0.6
  if (section.label) {
    page.text('F2', font.size + 0.5, MARGIN, page.y - font.size, section.label)
    page.y -= font.lead * 1.2
  }
  // Choruses indented, as chord sheets print them.
  const indent = section.kind === 'chorus' ? font.size * COURIER_ADVANCE * 2 : 0
  const width = font.columns - (indent > 0 ? 2 : 0)
  for (const line of section.lines) {
    if (line.kind === 'lyrics') {
      drawLyricLine(page, line.segments, MARGIN + indent, width, font)
      continue
    }
    page.ensure(font.lead)
    page.text('F5', font.size, MARGIN + indent, page.y - font.size, line.text, 0.3)
    page.y -= font.lead
  }
}

/** The pages' content streams (one string per page). */
export function layoutSheetPages(sheet: ChordSheet, options: SheetPdfOptions = {}): string[] {
  const size = options.fontSize ?? 10.5
  const font = {
    size,
    lead: size * 1.25,
    columns: Math.floor((PAGE_W - 2 * MARGIN) / (size * COURIER_ADVANCE)),
  }
  const page = new PageWriter()
  drawHeader(page, sheet, options.info ?? '')
  drawDiagrams(page, options.diagrams ?? [])
  page.y -= 6
  for (const section of sheet.sections) drawSection(page, section, font)
  return page.finish()
}

/** The PDF file: one page per content stream, the five base fonts. */
export function buildSheetPdf(sheet: ChordSheet, options: SheetPdfOptions = {}): Uint8Array {
  const pages = layoutSheetPages(sheet, options)
  const objects: string[] = []
  const add = (body: string) => {
    objects.push(body)
    return objects.length
  }
  const catalog = add('')
  const pagesId = add('')
  const fontIds = Object.entries(FONTS).map(
    ([key, name]) =>
      [key, add(`<< /Type /Font /Subtype /Type1 /BaseFont /${name} /Encoding /WinAnsiEncoding >>`)] as const,
  )
  const fonts = fontIds.map(([key, id]) => `/${key} ${id} 0 R`).join(' ')
  const kids: number[] = []
  for (const content of pages) {
    const stream = add(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`)
    kids.push(
      add(
        `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] ` +
          `/Resources << /Font << ${fonts} >> >> /Contents ${stream} 0 R >>`,
      ),
    )
  }
  objects[catalog - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`
  objects[pagesId - 1] =
    `<< /Type /Pages /Count ${kids.length} /Kids [${kids.map((id) => `${id} 0 R`).join(' ')}] >>`
  const title = pdfString(sheet.title || 'Song sheet')
  const info = add(`<< /Title ${title} /Producer (SereneTab) >>`)
  // Content is ASCII (pdfString escapes the rest), so string length = byte length.
  let out = '%PDF-1.4\n'
  const offsets: number[] = []
  objects.forEach((body, i) => {
    offsets.push(out.length)
    out += `${i + 1} 0 obj\n${body}\nendobj\n`
  })
  const xref = out.length
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
  for (const offset of offsets) out += `${String(offset).padStart(10, '0')} 00000 n \n`
  out += `trailer\n<< /Size ${objects.length + 1} /Root ${catalog} 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF\n`
  return new TextEncoder().encode(out)
}
