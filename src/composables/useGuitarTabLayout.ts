import { computed, type Ref } from 'vue'
import { useSongData } from './useSongData'
import editorCore from '../services/editor/editorCore'
import { classicalNotationLayoutState } from '../stores/classicalNotationLayoutState'
import type { RenderedTabRow } from '../types/tab'
import { getPageMargins } from '../utils/tabLayout'
import { getTabRowContentHeight } from '../services/editor/tabLayoutMetrics'
import { renderVersionState } from '../stores/renderVersionState'
import { phoneMusic } from '../stores/layoutModeState'
import { stripChords, stripHeight, type StripChord } from '../utils/songChords'

interface GuitarTabLayoutProps {
  trackId: number
  voiceId: number
  width: number
  height: number
}

/** Title and author above the first row. */
const HEADER_HEIGHT = 80
/** Phones have the title in their top row: only the hint of an empty track stands here. */
const PHONE_HINT_HEIGHT = 24
const PHONE_MARGIN_TOP = 6

/** Phones: the song's chords, shown once above the music (ChordStrip.vue). */
function useChordStrip(props: Readonly<GuitarTabLayoutProps>, width: Readonly<Ref<number>>) {
  const { reactiveSongData, songDataVersion } = useSongData()
  return computed<StripChord[]>(() => {
    if (!phoneMusic()) return []
    // read raw: these say when a chord may have changed
    void renderVersionState.song
    void renderVersionState.chords
    void songDataVersion.value
    return stripChords(reactiveSongData.measures?.[props.trackId], width.value)
  })
}

export function useGuitarTabLayout(props: Readonly<GuitarTabLayoutProps>) {
  const { reactiveSongData, songDataVersion, syncSongData } = useSongData()

  const margins = computed(() => getPageMargins(props.width, props.height))
  const paddingLeft = computed(() => margins.value.left)
  const paddingTop = computed(() => (phoneMusic() ? PHONE_MARGIN_TOP : margins.value.top))
  const tabGroupWidth = computed(() => props.width - 2 * paddingLeft.value)
  const pageWidth = computed(() => props.width)

  const songTitle = computed(() => reactiveSongData.songDescription?.title || 'Untitled')
  const songAuthor = computed(() => reactiveSongData.songDescription?.author || 'Unknown Artist')

  // Rows are sized from their own content (annotation lanes, rhythm, classical
  // staff); see `computeRowLanes`. This is only a fallback for rows without lanes.
  const rowHeight = computed(() => getTabRowContentHeight(props.trackId))

  // Empty-score hint. The scan stops at the first note, so for real songs it reads a few beats.
  const trackIsEmpty = computed(() => {
    const blocks = reactiveSongData.measures[props.trackId]
    if (blocks == null || blocks.length === 0) return false
    return blocks.every((voices) =>
      voices.every((beats) => beats.every((beat) => !beat.notes.some((note) => note != null))),
    )
  })

  const chordStrip = useChordStrip(props, tabGroupWidth)

  const headerHeight = computed(() => {
    if (!phoneMusic()) return HEADER_HEIGHT
    if (chordStrip.value.length > 0) return stripHeight(chordStrip.value.length, tabGroupWidth.value)
    return trackIsEmpty.value ? PHONE_HINT_HEIGHT : 0
  })

  const tabRows = computed<RenderedTabRow[]>(() => {
    // Edits bump these (stores/renderVersionState.ts); reading them makes the layout re-run.
    void renderVersionState.song
    void songDataVersion.value

    if (classicalNotationLayoutState.active) {
      void classicalNotationLayoutState.version
    }

    if (editorCore.ensureSongInitialized()) {
      syncSongData()
    }

    return editorCore.buildModernTabRows(
      props.trackId,
      props.voiceId,
      reactiveSongData.measures?.[props.trackId] || [],
      {
        availableWidth: tabGroupWidth.value,
        headerHeight: headerHeight.value,
        paddingTop: paddingTop.value,
        tabInformationHeight: headerHeight.value,
      },
    )
  })

  /** Height of the playback bar in the row it is in (strings down to the row's bottom). */
  function getPlaybackBarHeight(rowY: number): number {
    const row = tabRows.value.find((candidate) => candidate.yOffset === rowY)
    if (!row || row.top == null || row.height == null) {
      return rowHeight.value
    }
    return row.top + row.height - row.yOffset
  }

  const totalHeight = computed(() => {
    const lastRow = tabRows.value.at(-1)
    if (lastRow?.top != null && lastRow.height != null) {
      return lastRow.top + lastRow.height + 100
    }
    return headerHeight.value + tabRows.value.length * rowHeight.value + 100
  })

  return {
    songDataVersion,
    paddingLeft,
    paddingTop,
    tabGroupWidth,
    pageWidth,
    songTitle,
    songAuthor,
    trackIsEmpty,
    chordStrip,
    headerHeight,
    tabRows,
    getPlaybackBarHeight,
    totalHeight,
    rowHeight,
  }
}
