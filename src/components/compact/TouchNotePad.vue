<template>
  <section id="touchNotePad" class="note-pad" aria-label="Note entry">
    <span class="note-pad__position visually-hidden" aria-live="polite">{{ positionLabel }}</span>

    <div class="note-pad__tabs">
      <div class="note-pad__tablist" role="tablist" aria-label="Note pad">
        <button
          v-for="tab in TABS"
          :id="`touchPadTab-${tab.id}`"
          :key="tab.id"
          type="button"
          role="tab"
          class="note-pad__tab"
          :aria-selected="!touchPadState.collapsed && touchPadState.tab === tab.id"
          :aria-controls="touchPadState.collapsed ? undefined : 'touchPadPanel'"
          @click="openTab(tab.id)"
        >{{ tab.label }}</button>
      </div>
      <button id="touchVoice" type="button" class="note-pad__voice" :class="{ 'is-voice2': voice === 1 }" :aria-label="`Voice ${voice + 1}, switch to voice ${2 - voice}`" @click="toolbarAction(voice === 0 ? 'voice1' : 'voice0').run()">
        <small>Voice</small> {{ voice + 1 }}
      </button>
      <button v-if="!phoneShellState.landscape" id="touchPadCollapse" type="button" class="note-pad__collapse" aria-label="Keys" :aria-expanded="!touchPadState.collapsed" @click="touchPadState.collapsed = !touchPadState.collapsed">
        <AppIcon :name="touchPadState.collapsed ? 'chevron-up' : 'chevron-down'" :size="22" />
      </button>
    </div>

    <div v-if="!touchPadState.collapsed && touchPadState.tab !== 'notes'" id="touchPadPanel" :key="touchPadState.tab" class="note-pad__panel" role="tabpanel" :aria-labelledby="`touchPadTab-${touchPadState.tab}`" tabindex="0">
      <div v-for="group in panelGroups" :key="group.label" class="note-pad__tiles" role="group" :aria-label="group.label">
        <button
          v-for="action in group.actions"
          :key="action.id"
          type="button"
          class="phone-key note-pad__tile"
          :class="{ 'is-current': isPressed(action) }"
          :aria-label="action.musicFont ? action.label : undefined"
          :aria-pressed="isPressed(action)"
          :disabled="toolbar.isDisabled(action.id)"
          :title="SHORT_LABELS[action.id] ? action.label : undefined"
          :data-action="action.id"
          @click="action.run()"
        >
          <AppIcon v-if="action.icon" :name="action.icon" :size="24" />
          <svg v-else-if="ICONS[action.id]" viewBox="0 0 24 24" aria-hidden="true"><path :d="ICONS[action.id]" /></svg>
          <span v-else class="note-pad__glyph" :class="{ 'note-pad__glyph--music': action.musicFont }">{{ action.text }}</span>
          <span v-if="!action.musicFont" class="note-pad__tile-label">{{ SHORT_LABELS[action.id] ?? action.label }}</span>
        </button>
      </div>
    </div>

    <div v-else-if="!touchPadState.collapsed" id="touchPadPanel" class="note-pad__notes" role="tabpanel" aria-labelledby="touchPadTab-notes">
    <!-- The last frets entered, newest first; only where the tab keeps half the screen. -->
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

    <!-- Moving and deleting stay put; what doesn't fit beside them scrolls. -->
    <div class="note-pad__controls" :class="{ 'note-pad__row': fullRows }">
      <button v-if="useFretboard && !isDrumTrack" type="button" class="phone-key phone-key--text" aria-label="123, number keys" @click="Settings.touchFretboard = false">123</button>
      <button v-for="arrow in fullRows && !useFretboard ? ARROWS : ARROWS.slice(0, 2)" :key="arrow.to" type="button" class="phone-key" :aria-label="arrow.label" @click="move(arrow.to)">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path :d="arrow.path" /></svg>
      </button>
      <button type="button" class="phone-key phone-key--danger" aria-label="Delete note" @click="deleteSelectedNotes()">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 6H9l-5 6 5 6h11z" /><path d="M12 9.5l5 5M17 9.5l-5 5" /></svg>
      </button>
      <template v-if="fullRows">
        <PadKey v-for="key in controlKeys" :key="key.id" v-bind="key" />
      </template>
      <PadStrip v-else class="note-pad__lengths" role="group" aria-label="Note length and rhythm" :shown="currentLength">
        <PadKey v-for="key in [...lengthKeys, ...controlKeys]" :key="key.id" v-bind="key" />
        <button v-for="arrow in ARROWS.slice(2)" :key="arrow.to" type="button" class="phone-key" :aria-label="arrow.label" @click="move(arrow.to)">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path :d="arrow.path" /></svg>
        </button>
      </PadStrip>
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

    <div v-if="fullRows && phoneShellState.landscape && !useFretboard" class="note-pad__lengths note-pad__lengths--grid" role="group" aria-label="Note length and rhythm">
      <PadKey v-for="key in lengthKeys" :key="key.id" v-bind="key" />
    </div>
    <PadStrip v-else-if="fullRows" class="note-pad__lengths" role="group" aria-label="Note length and rhythm" :shown="currentLength">
      <PadKey v-for="key in lengthKeys" :key="key.id" v-bind="key" />
    </PadStrip>
    </div>
  </section>
</template>

<script setup lang="ts">
import { selectionState } from '../../stores/selectionState'
import { computed, h, onMounted, ref, toRef, type FunctionalComponent } from 'vue'
import { deleteSelectedNotes, hasExplicitNoteSelection, makeRestAtCursor, moveSelection, placeNote, placeNoteOnString } from '../../services/editor/noteEntry'
import { actionsInGroup, groupsOfTab, toolbarAction, type ToolbarAction } from '../../services/editor/toolbarActions'
import { useToolbarState } from '../../composables/useToolbarState'
import { editorScopeState } from '../../stores/editorScopeState'
import { noteInputState } from '../../stores/noteInputState'
import { touchPadState, type TouchPadTab } from '../../stores/touchPadState'
import { buzz } from '../../utils/haptics'
import { restShape } from '../../utils/restGlyphs'
import PadStrip from './PadStrip.vue'
import { toggleDrumAtCursor } from '../../services/editor/drumTracks'
import { drumLabel, drumName } from '../../utils/drumMap'
import { useSongData } from '../../composables/useSongData'
import { useTabSelection } from '../../composables/useTabSelection'
import { phoneShellState } from '../../stores/phoneShellState'
import { recentFretsState, rememberFret } from '../../stores/recentFretsState'
import { typedEventBus } from '../../utils/typedEventBus'
import { formatCursorPosition } from '../../utils/positionLabel'
import Settings from '../../stores/settingsState'
import type { FretboardMark } from '../../utils/fretboard'
import Fretboard from '../Fretboard.vue'
import AppIcon from '../AppIcon.vue'
import type { IconName } from '../../assets/icons/icons'

const TABS: { id: TouchPadTab; label: string }[] = [
  { id: 'notes', label: 'Notes' },
  { id: 'effects', label: 'Effects' },
  { id: 'bar', label: 'Bar' },
  { id: 'text', label: 'Text' },
]
/** Where the toolbar's label is too long for a tile; the full one is its title. */
const SHORT_LABELS: Record<string, string> = {
  pullDown: 'Hammer-on',
  timeMeter: 'Time',
  bpmMeter: 'Tempo',
  keySignature: 'Key',
  repeatAlternative: 'Volta',
  addDirection: 'Segno, Coda',
  selectBar: 'Select bar',
  slashBeat: 'Slash notation',
}
/** The actions that have no icon in the toolbar. */
const ICONS: Record<string, string> = {
  selectBar: 'M4 5v14M20 5v14M8 8h8v8H8z',
  insertBeat: 'M4 5v14M20 5v14M12 8v8M8 12h8',
  deleteBeat: 'M4 5v14M20 5v14M8 12h8',
}
/** Commands: they have no state to show. */
const COMMANDS = new Set(['addMeasure', 'removeMeasure', 'selectBar', 'insertBeat', 'deleteBeat', 'slashBeat'])
const ARROWS = [
  { to: 'left', label: 'Previous beat', path: 'm15 5-7 7 7 7' },
  { to: 'right', label: 'Next beat', path: 'm9 5 7 7-7 7' },
  { to: 'up', label: 'Higher string', path: 'm5 15 7-7 7 7' },
  { to: 'down', label: 'Lower string', path: 'm5 9 7 7 7-7' },
] as const
const TOP_FRET = 24
const REST_PATH = restShape('q').paths[0].d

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
const showRecentFrets = computed(() => phoneShellState.recentFrets && !phoneShellState.landscape && !isDrumTrack.value && !useFretboard.value && recentFrets.value.length > 0)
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

const toolbar = useToolbarState(toRef(noteInputState, 'tuplet'))
const isPressed = (action: ToolbarAction): boolean | undefined =>
  COMMANDS.has(action.id) ? undefined : (action.pressed?.() ?? toolbar.isPressed(action.id))
const voice = computed(() => editorScopeState.currentVoiceId)

// From the toolbar's table, so a new tool shows up here too.
const panelGroups = computed<{ label: string; actions: ToolbarAction[] }[]>(() => {
  if (touchPadState.tab === 'effects')
    return [
      { label: 'Effects', actions: groupsOfTab('effects').flatMap(({ id }) => actionsInGroup(id)) },
      { label: 'Dynamics', actions: actionsInGroup('dynamics') },
    ]
  if (touchPadState.tab === 'text') return [{ label: 'Text', actions: actionsInGroup('text') }]
  return [
    { label: 'Bar', actions: actionsInGroup('bar') },
    { label: 'Beats', actions: ['selectBar', 'insertBeat', 'deleteBeat', 'slashBeat'].map(toolbarAction) },
  ]
})

function openTab(tab: TouchPadTab): void {
  touchPadState.tab = tab
  touchPadState.collapsed = false
}

/** Room for the keys in rows of their own; otherwise they share one that scrolls. */
const fullRows = computed(() => phoneShellState.tall && (phoneShellState.landscape || !useFretboard.value))

interface PadKeyProps {
  id: string
  label: string
  icon?: IconName
  path?: string
  current?: boolean
  run: () => void
}
const PadKey: FunctionalComponent<PadKeyProps> = ({ id, label, icon, path, current, run }) =>
  h(
    'button',
    {
      type: 'button',
      class: ['phone-key', { 'is-current': current }],
      'aria-label': label,
      'aria-pressed': current,
      'data-action': id,
      onClick: run,
    },
    icon
      ? h(AppIcon, { name: icon, size: 24 })
      : h(
          'svg',
          // The tab's own rest sign is drawn around its middle, and filled.
          id === 'makeRest'
            ? { viewBox: '-10 -10 20 20', class: 'note-pad__rest', 'aria-hidden': 'true' }
            : { viewBox: '0 0 24 24', 'aria-hidden': 'true' },
          h('path', { d: path }),
        ),
  )
PadKey.props = ['id', 'label', 'icon', 'path', 'current', 'run']

const actionKey = (id: string): PadKeyProps => {
  const action = toolbarAction(id)
  return { id, label: action.label, icon: action.icon, current: isPressed(action) === true, run: action.run }
}
const LENGTHS = actionsInGroup('length').map((action) => action.id)
const currentLength = computed(() => LENGTHS.find((id) => toolbar.isPressed(id)) ?? null)
const autoAdvanceKey = computed<PadKeyProps>(() => ({
  id: 'autoAdvance',
  label: 'Move on after each note',
  path: 'M4 12h10M10 7l5 5-5 5M19 6v12',
  current: touchPadState.autoAdvance,
  run: () => (touchPadState.autoAdvance = !touchPadState.autoAdvance),
}))
const lengthKeys = computed<PadKeyProps[]>(() => {
  const rhythm = ['dotted', 'tuplet']
  // Beside the tab they are two rows of five; the rarest two are in the note menu.
  if (phoneShellState.landscape && fullRows.value && !useFretboard.value)
    return [...[...LENGTHS.slice(0, 6), ...rhythm, 'tied'].map(actionKey), autoAdvanceKey.value]
  return [...[...LENGTHS.slice(0, 6), ...rhythm, ...LENGTHS.slice(6), 'doubleDotted'].map(actionKey), autoAdvanceKey.value]
})
/** Beside the arrows; sideways there is no room for the tie, it is with the lengths. */
const controlKeys = computed<PadKeyProps[]>(() => {
  const rest = { id: 'makeRest', label: 'Make rest', path: REST_PATH, run: placeRest }
  return phoneShellState.landscape && fullRows.value && !useFretboard.value ? [rest] : [rest, actionKey('tied')]
})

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

/** Moves the cursor and keeps it on the screen. */
function move(direction: 'left' | 'right' | 'up' | 'down'): void {
  const before = selectionState.cursor.blockId
  moveSelection(direction)
  const { trackId, voiceId, blockId } = selectionState.cursor
  if (blockId !== before) typedEventBus.emit('navigation.scrollToBlock', { trackId, voiceId, blockId })
}

function entered(): void {
  buzz()
  if (touchPadState.autoAdvance) move('right')
}

function placeFret(fret: number): void {
  if (!hasExplicitNoteSelection() || Number.isNaN(fret)) return
  const { trackId, blockId, voiceId, beatId, string } = selectionState.cursor
  placeNote(trackId, blockId, voiceId, beatId, string, fret)
  rememberFret(fret)
  entered()
}

function placeOnString(string: number, fret: number): void {
  if (!placeNoteOnString(string, fret)) return
  rememberFret(fret)
  entered()
}

function placeRest(): void {
  // On a rest already, there is still a beat to pass.
  makeRestAtCursor()
  entered()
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
.note-pad :deep(svg:not(.app-icon, .note-pad__rest)) {
  width: 24px;
  height: 24px;
  fill: none;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.75;
}

.note-pad :deep(.note-pad__rest) {
  width: 26px;
  height: 26px;
  fill: currentColor;
}

.note-pad__notes {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 6px;
}

.note-pad__tabs,
.note-pad__tablist {
  display: flex;
  gap: 6px;
}

.note-pad__tablist {
  flex: 4 1 0;
}

.note-pad .note-pad__tab,
.note-pad .note-pad__voice,
.note-pad .note-pad__collapse {
  flex: 1 1 0;
  height: 44px;
  border-radius: 10px;
  color: var(--color-text-muted);
  font-size: 14px;
}

.note-pad .note-pad__tab[aria-selected='true'] {
  background: var(--color-accent-soft);
  color: var(--color-on-accent-soft);
  font-weight: 600;
}

.note-pad .note-pad__voice {
  color: var(--color-text);
  font-size: 15px;
  font-weight: 600;
  line-height: 1;
}

.note-pad .note-pad__voice small {
  display: block;
  font-size: 11px;
  font-weight: 400;
}

.note-pad .note-pad__voice.is-voice2 {
  color: var(--tab-voice2);
}

.note-pad .note-pad__collapse {
  display: grid;
  place-items: center;
}

/* As high as the keys of the Notes page, so the tab stays where it is. */
.note-pad__panel {
  display: flex;
  flex-direction: column;
  gap: 6px;
  height: 144px;
  overflow-y: auto;
  overscroll-behavior: contain;
}

@media (orientation: portrait) and (min-height: 740px) {
  .note-pad__panel {
    height: 194px;
  }
}

.note-pad__panel:focus-visible {
  outline: 2px solid var(--color-focus);
}

.note-pad__tiles {
  display: grid;
  flex: none;
  grid-template-columns: repeat(auto-fill, minmax(62px, 1fr));
  gap: 6px;
}

.note-pad .note-pad__tile {
  align-content: center;
  gap: 2px;
  height: 56px;
  padding: 0 2px;
}

.note-pad__tile-label {
  font-size: 11px;
  line-height: 1.1;
}

.note-pad__glyph {
  font-size: 18px;
  font-weight: 700;
  line-height: 24px;
}

.note-pad__glyph--music {
  font-family: 'Times New Roman', Georgia, serif;
  font-style: italic;
}

.note-pad .note-pad__tile:disabled {
  background: none;
  color: var(--color-text-faint);
}

.note-pad__controls {
  display: flex;
  gap: 6px;
}

.note-pad__controls > .phone-key {
  flex: 0 0 44px;
}

.note-pad__row {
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

/* What is left of half the screen after the top row, the mode bar, the pad's tabs and its row of keys. */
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

  .note-pad__lengths--grid {
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    gap: 6px;
  }

  .note-pad__panel {
    height: calc(100vh - 66px);
  }

  .note-pad__board .note-pad__fretboard {
    --fretboard-row: 24px !important;
  }
}
</style>
