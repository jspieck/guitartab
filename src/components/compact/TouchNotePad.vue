<template>
  <section id="touchNotePad" class="note-pad" aria-label="Note entry">
    <span class="note-pad__position visually-hidden" aria-live="polite">{{ positionLabel }}</span>

    <!-- The last frets entered, newest first. On top, so the keys under it never move; only where
         the tab keeps half the screen. -->
    <div v-if="showRecentFrets" id="touchRecentFrets" class="note-pad__row" role="group" aria-label="Recent frets">
      <button
        v-for="fret in recentFrets"
        :key="fret"
        type="button"
        class="phone-key note-pad__recent"
        :class="{ 'is-current': fret === currentFret }"
        :aria-label="`Fret ${fret}`"
        :data-recent-fret="fret"
        @click="placeFret(fret)"
      >{{ fret }}</button>
    </div>

    <div class="note-pad__row">
      <button v-for="arrow in ARROWS" :key="arrow.to" type="button" class="phone-key" :aria-label="arrow.label" @click="moveSelection(arrow.to)">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path :d="arrow.path" /></svg>
      </button>
      <button type="button" class="phone-key phone-key--danger" aria-label="Delete note" @click="deleteSelectedNotes()">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 6H9l-5 6 5 6h11z" /><path d="M12 9.5l5 5M17 9.5l-5 5" /></svg>
      </button>
      <button v-if="useFretboard && !isDrumTrack" type="button" class="phone-key phone-key--text" aria-label="123, number keys" @click="Settings.touchFretboard = false">123</button>
      <button id="touchEffects" type="button" class="phone-key note-pad__effects" aria-haspopup="dialog" @click="openNoteMenuAtCursor()">Effects</button>
    </div>

    <!-- Drum tracks: a pad per line of the drum map (top line first); a tap turns the hit on or off -->
    <div v-if="isDrumTrack" id="touchDrumPads" class="note-pad__drums" role="group" aria-label="Drums" :style="{ '--drum-columns': drumColumns }">
      <button
        v-for="midi in drumPads"
        :key="midi"
        type="button"
        class="phone-key note-pad__drum"
        :class="{ 'is-current': beatDrums.has(midi) }"
        :aria-pressed="beatDrums.has(midi)"
        :data-drum="midi"
        @click="toggleDrumAtCursor(midi)"
      >
        <span class="note-pad__drum-label">{{ drumLabel(midi) }}</span>
        <span class="note-pad__drum-name">{{ drumName(midi) }}</span>
      </button>
    </div>
    <div v-else-if="useFretboard" class="note-pad__board" :style="{ '--strings': numStrings }">
      <Fretboard
        id="touchFretboard"
        class="note-pad__fretboard"
        input
        :num-strings="numStrings"
        :capo="capo"
        :marks="beatMarks"
        :selected-string="currentSelection?.stringIndex ?? null"
        :focus-neck-fret="focusNeckFret"
        @pick="placeOnString"
      />
    </div>
    <div v-else class="note-pad__frets" role="group" aria-label="Fret">
      <button
        v-for="fret in visibleFrets"
        :key="fret"
        type="button"
        class="phone-key"
        :class="{ 'is-current': fret === currentFret }"
        :data-fret="fret"
        @click="placeFret(fret)"
      >{{ fret }}</button>
      <button type="button" class="phone-key phone-key--text note-pad__page" :aria-label="highFrets ? `Show frets ${otherPage}` : `${firstHighFret}+, show frets ${otherPage}`" @click="highFrets = !highFrets">
        {{ highFrets ? otherPage : `${firstHighFret}+` }}
      </button>
      <!-- Both pages fill two rows: the second one has a fret more instead of this key. -->
      <button v-if="!highFrets || phoneShellState.landscape" type="button" class="phone-key" aria-label="Fretboard" @click="Settings.touchFretboard = true"><AppIcon name="guitar" :size="22" /></button>
    </div>

    <div class="note-pad__lengths" role="group" aria-label="Note length">
      <button
        v-for="length in LENGTHS"
        :key="length.code"
        type="button"
        class="phone-key"
        :class="{ 'is-current': length.code === currentLength }"
        :aria-label="length.label"
        :aria-pressed="length.code === currentLength"
        :data-length="length.code"
        @click="setLength(length.code)"
      ><AppIcon :name="length.icon" :size="24" /></button>
      <button type="button" class="phone-key" :class="{ 'is-current': isDotted }" aria-label="Dotted" :aria-pressed="isDotted" @click="toggleDot">
        <AppIcon name="dotted" :size="24" />
      </button>
    </div>
  </section>
</template>

<script setup lang="ts">
import { selectionState } from '../../stores/selectionState'
import { computed, onMounted, ref } from 'vue'
import { deleteSelectedNotes, hasExplicitNoteSelection, moveSelection, placeNote, placeNoteOnString } from '../../services/editor/noteEntry'
import { toggleDrumAtCursor } from '../../services/editor/drumTracks'
import { drumLabel, drumName } from '../../utils/drumMap'
import { useSongData } from '../../composables/useSongData'
import { useTabSelection } from '../../composables/useTabSelection'
import { applyNoteLengthSelection } from '../../services/menuActionCommands'
import { noteLengthSpecialSelect } from '../../services/editor/durationModifierCommands'
import { openNoteMenuAtCursor } from '../../services/editor/noteMenu'
import { phoneShellState } from '../../stores/phoneShellState'
import { recentFretsState, rememberFret } from '../../stores/recentFretsState'
import { typedEventBus } from '../../utils/typedEventBus'
import type { NoteLengthCode } from '../../types/tab'
import { formatCursorPosition } from '../../utils/positionLabel'
import Settings from '../../stores/settingsState'
import type { FretboardMark } from '../../utils/fretboard'
import Fretboard from '../Fretboard.vue'
import AppIcon from '../AppIcon.vue'
import type { IconName } from '../../assets/icons/icons'

// Icons, not Unicode note glyphs: those fall back to colour emoji fonts on some systems.
const LENGTHS: { code: NoteLengthCode, icon: IconName, label: string }[] = [
  { code: 'w', icon: 'note-whole', label: 'Whole note' },
  { code: 'h', icon: 'note-half', label: 'Half note' },
  { code: 'q', icon: 'note-quarter', label: 'Quarter note' },
  { code: 'e', icon: 'note-eighth', label: 'Eighth note' },
  { code: 's', icon: 'note-16th', label: 'Sixteenth note' },
  { code: 't', icon: 'note-32nd', label: 'Thirty-second note' },
]
const ARROWS = [
  { to: 'left', label: 'Previous beat', path: 'm15 5-7 7 7 7' },
  { to: 'right', label: 'Next beat', path: 'm9 5 7 7-7 7' },
  { to: 'up', label: 'Higher string', path: 'm5 15 7-7 7 7' },
  { to: 'down', label: 'Lower string', path: 'm5 9 7 7 7-7' },
] as const
const TOP_FRET = 24

const { reactiveSongData } = useSongData()
const { currentSelection } = useTabSelection()
const highFrets = ref(false)

/** The keys show the neck in two pages; the wider pad beside the tab fits more on the first. */
const firstHighFret = computed(() => (phoneShellState.landscape ? 16 : 12))
const visibleFrets = computed(() => {
  const from = highFrets.value ? 12 : 0
  const to = highFrets.value ? TOP_FRET : firstHighFret.value - 1
  return Array.from({ length: to - from + 1 }, (_, index) => from + index)
})
const otherPage = computed(() => (highFrets.value ? `0–${firstHighFret.value - 1}` : `12–${TOP_FRET}`))
const recentFrets = computed(() => recentFretsState.frets)
const showRecentFrets = computed(() => phoneShellState.tall && !isDrumTrack.value && !useFretboard.value && recentFrets.value.length > 0)
const isDrumTrack = computed(() => {
  const trackId = currentSelection.value?.trackId ?? reactiveSongData.currentTrackId ?? 0
  return reactiveSongData.playBackInstrument?.[trackId]?.instrument === 'drums'
})

const currentBeat = computed(() => {
  const selection = currentSelection.value
  if (!selection) return null
  return reactiveSongData.measures?.[selection.trackId]?.[selection.blockId]?.[selection.voiceId]?.[selection.beatIndex] ?? null
})
const currentFret = computed(() => {
  const selection = currentSelection.value
  if (!selection) return null
  return currentBeat.value?.notes?.[selection.stringIndex]?.fret ?? null
})
const currentLength = computed(() => (currentBeat.value?.duration ?? '').charAt(0))
const isDotted = computed(() => currentBeat.value?.dotted === true)

/** The drum track's lines, top first, and the drums hit on the cursor's beat. */
const drumPads = computed(() => [...(currentTrack.value?.drumMap ?? [])].reverse())
/** Two rows, as high as the fret keys, up to twelve drums. */
const drumColumns = computed(() => Math.min(6, Math.max(4, Math.ceil(drumPads.value.length / 2))))
const beatDrums = computed(() => new Set(Array.from(currentBeat.value?.notes ?? [], (note) => note?.fret)))

const useFretboard = computed(() => Settings.touchFretboard)
const currentTrack = computed(() => {
  const trackId = currentSelection.value?.trackId ?? reactiveSongData.currentTrackId ?? 0
  return reactiveSongData.tracks?.[trackId]
})
const numStrings = computed(() => currentTrack.value?.numStrings ?? 6)
const capo = computed(() => Math.max(0, currentTrack.value?.capo ?? 0))

/** The notes of the beat at the cursor, on the neck (tab fret + capo). */
const beatMarks = computed<FretboardMark[]>(() => {
  const notes = currentBeat.value?.notes ?? []
  const cursorString = currentSelection.value?.stringIndex
  const marks: FretboardMark[] = []
  Array.from(notes, (note, string) => {
    if (note != null && note.fret >= 0) marks.push({ string, neckFret: note.fret + capo.value, current: string === cursorString })
  })
  return marks
})
const focusNeckFret = computed(() => (currentFret.value == null ? null : currentFret.value + capo.value))

const positionLabel = computed(() => {
  const selection = currentSelection.value
  if (!selection) return 'Tap a string in the tab'
  const numStrings = reactiveSongData.tracks?.[selection.trackId]?.numStrings ?? 6
  return formatCursorPosition(
    { blockId: selection.blockId, beatId: selection.beatIndex, string: selection.stringIndex },
    numStrings,
  )
})

function placeFret(fret: number): void {
  if (!hasExplicitNoteSelection() || Number.isNaN(fret)) return
  const { trackId, blockId, voiceId, beatId, string } = selectionState.cursor
  placeNote(trackId, blockId, voiceId, beatId, string, fret)
  rememberFret(fret)
}

function placeOnString(string: number, fret: number): void {
  if (placeNoteOnString(string, fret)) rememberFret(fret)
}

function setLength(code: NoteLengthCode): void {
  applyNoteLengthSelection(code)
}

function toggleDot(): void {
  noteLengthSpecialSelect('dotted', 3, null)
}

onMounted(() => {
  // Start at the cursor (the first beat if nothing was picked yet) so the pad works at once.
  if (!hasExplicitNoteSelection()) {
    typedEventBus.emit('navigation.setClickedPos', { ...selectionState.cursor })
  }
})
</script>

<style scoped>
.note-pad {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 6px;
  margin: 0 -2px;
  padding: 8px 0;
}

/* The pad's own line icons; AppIcon draws itself. */
.note-pad svg:not(.app-icon) {
  width: 24px;
  height: 24px;
  fill: none;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.75;
}

.note-pad__row,
.note-pad__lengths {
  display: grid;
  grid-auto-columns: minmax(0, 1fr);
  grid-auto-flow: column;
  gap: 6px;
}

.note-pad__frets {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 6px;
}

.note-pad .note-pad__effects {
  font-size: 13px;
}

.note-pad__drums {
  display: grid;
  grid-template-columns: repeat(var(--drum-columns), minmax(0, 1fr));
  gap: 6px;
}

.note-pad .note-pad__drum {
  align-content: center;
  line-height: 1.15;
}

.note-pad__drum-label {
  font-size: 15px;
  font-weight: 600;
}

.note-pad__drum-name {
  max-width: 100%;
  overflow: hidden;
  font-size: 11px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* What is left of half the screen after the top row, the mode bar and the pad's two other rows. */
.note-pad__board {
  --board-height: calc(50vh - 254px - env(safe-area-inset-top) - env(safe-area-inset-bottom));
}

.note-pad__board .note-pad__fretboard {
  --fretboard-row: clamp(17px, calc(var(--board-height) / var(--strings)), 30px) !important;
}

/* Low phones have no room for the fret numbers; the inlays still show the place. */
@media (orientation: portrait) and (max-height: 719px) {
  .note-pad__board {
    --board-height: calc(50vh - 231px - env(safe-area-inset-top) - env(safe-area-inset-bottom));
  }

  .note-pad__board :deep(.fretboard__numbers) {
    display: none;
  }
}

/* Beside the tab when the phone is held sideways (phone.css): narrower, more rows. */
@media (orientation: landscape) and (max-height: 500px) {
  .note-pad {
    width: 316px;
    margin: 0;
    padding: 8px 10px;
  }

  .note-pad__frets {
    grid-template-columns: repeat(6, minmax(0, 1fr));
  }

  .note-pad__lengths {
    grid-auto-flow: row;
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }

  .note-pad__board .note-pad__fretboard {
    --fretboard-row: 24px !important;
  }
}
</style>
