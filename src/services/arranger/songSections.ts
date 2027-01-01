import type { MeasureMetaInfo } from '../../types/song'
import { markerSections, type MarkerSection } from '../../utils/markerSections'

export interface SongSection extends MarkerSection {
  /** the bars before the first marker: no name of their own */
  leadIn?: boolean
}

/** The song as a row of sections without gaps: bars before the first marker are one too. Empty without markers. */
export function songSections(measureMeta: readonly MeasureMetaInfo[]): SongSection[] {
  const sections: SongSection[] = markerSections(measureMeta)
  if (sections.length > 0 && sections[0].startBlock > 0)
    sections.unshift({ text: '', startBlock: 0, endBlock: sections[0].startBlock, leadIn: true })
  return sections
}

/** What a section is called in messages and menus. */
export function sectionName(section: Pick<SongSection, 'text' | 'leadIn'>): string {
  return section.text.trim() || (section.leadIn ? 'Start' : 'Untitled')
}
