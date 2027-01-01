<template>
  <BaseModal :modal-id="DIALOGS.DRUM_GRID.id" resize="x">
    <template #title>Step grid</template>
    <div class="drum-grid">
      <p v-if="drumMap == null" class="drum-grid-hint">Select a drum track to edit its bars as a step grid.</p>
      <template v-else>
        <div class="drum-grid-bar">
          <button type="button" class="drum-grid-nav" aria-label="Previous bars" :disabled="start <= 0" @click="goTo(start - shown)">
            <AppIcon name="bar-back" />
          </button>
          <span class="drum-grid-title">{{ barsLabel }}<span v-if="voiceId === 1"> · voice 2</span></span>
          <button type="button" class="drum-grid-nav" aria-label="Next bars" :disabled="start + shown >= barCount" @click="goTo(start + shown)">
            <AppIcon name="bar-forward" />
          </button>
          <label class="drum-grid-field">
            Show
            <select v-model.number="shown" aria-label="Bars shown">
              <option :value="1">1 bar</option>
              <option :value="2">2 bars</option>
              <option :value="4">4 bars</option>
            </select>
          </label>
          <label class="drum-grid-field">
            Step
            <select :value="activeStep" aria-label="Step length" @change="step = ($event.target as HTMLSelectElement).value as GridStep">
              <option v-for="one in stepChoices" :key="one" :value="one">{{ STEP_NAMES[one] }}</option>
            </select>
          </label>
          <div class="drum-grid-strokes" role="radiogroup" aria-label="How hard">
            <label v-for="(name, one) in STROKES" :key="one" :class="{ 'is-on': strength === one }">
              <input v-model="strength" class="visually-hidden" type="radio" name="drumGridStrength" :value="one" />
              <span class="drum-grid-sample" :class="`drum-grid-cell--${one}`" aria-hidden="true"></span>{{ name }}
            </label>
          </div>
          <button id="drumGridUndo" type="button" class="drum-grid-nav" aria-label="Undo" title="Undo" :disabled="!canUndo"
            @click="undoHistory.undo()">
            <AppIcon name="undo" />
          </button>
        </div>
        <p v-if="offGrid" class="drum-grid-warning" role="note">
          Some hits are between these steps. Painting in their bar puts them on the grid.
        </p>
        <!-- Drag along the numbers or the drum names to scroll; dragging over the cells paints. -->
        <div class="drum-grid-scroll" @pointerdown="startStroke" @pointermove="moveStroke" @pointerup="endStroke" @pointercancel="stroke = null">
          <div class="drum-grid-ruler" aria-hidden="true">
            <span class="drum-grid-corner"></span>
            <span v-for="cell in columns" :key="cell.key" class="drum-grid-tick" :class="gapClass(cell)">{{ cell.tick }}</span>
          </div>
          <div class="drum-grid-rows" role="grid" :aria-label="`Drums of ${barsLabel.toLowerCase()}`" @keydown="onGridKey">
            <div v-for="(midi, row) in rows" :key="midi" class="drum-grid-row" role="row">
              <span class="drum-grid-head" role="rowheader">
                <button type="button" class="drum-grid-drum" :title="`${drumName(midi)} (hear it)`" @click="playDrum(trackId, voiceId, midi)">
                  <span class="drum-grid-label">{{ drumLabel(midi) }}</span>
                  <span class="drum-grid-name">{{ drumName(midi) }}</span>
                </button>
              </span>
              <button
                v-for="(cell, column) in columns"
                :key="cell.key"
                type="button"
                role="gridcell"
                class="drum-grid-cell"
                :class="[gapClass(cell), stateOf(cell, midi) && `drum-grid-cell--${stateOf(cell, midi)}`]"
                :aria-selected="stateOf(cell, midi) != null"
                :aria-label="cellLabel(cell, midi)"
                :tabindex="row === focus.row && column === focus.column ? 0 : -1"
                :data-row="row"
                :data-column="column"
                @click="onClick(row, column)"
                @focus="Object.assign(focus, { row, column })"
              ></button>
            </div>
          </div>
        </div>
        <form class="drum-grid-save" @submit.prevent="save">
          <label for="drumGridName">Save {{ barsLabel.toLowerCase() }} as my groove</label>
          <input id="drumGridName" v-model="grooveName" type="text" maxlength="60" placeholder="Name" :disabled="!canSave" />
          <button id="drumGridSave" type="submit" class="modal-secondary-button" :disabled="!canSave">Save</button>
          <button type="button" class="modal-secondary-button" @click="openDialog(DIALOGS.GROOVES)">Grooves…</button>
          <button type="button" class="drum-grid-link" @click="openDialog(DIALOGS.DRUM_INFO, {})">Drum map…</button>
        </form>
        <p class="drum-grid-hint" aria-live="polite">{{ message || hint }}</p>
      </template>
    </div>
  </BaseModal>
</template>

<script setup lang="ts">
import { computed, nextTick, reactive, ref, watch } from 'vue'
import BaseModal from './BaseModal.vue'
import AppIcon from './AppIcon.vue'
import Song from '../stores/song'
import { isDialogOpen } from '../stores/dialogState'
import { layoutModeState } from '../stores/layoutModeState'
import { selectionState } from '../stores/selectionState'
import { DIALOGS, openDialog } from '../services/dialogs/dialogs'
import { drumGridOf, type GridCell, setDrumGridCells } from '../services/editor/drumGridEditing'
import { drumMapOf, playDrum } from '../services/editor/drumTracks'
import { undoAvailability, undoHistory } from '../services/editor/editCommands'
import { drumLabel, drumName } from '../utils/drumMap'
import { fittingStep, GRID_STEPS, type GridStep, type HitStrength, stepFitsBar } from '../utils/drumGrid'
import { typedEventBus } from '../utils/typedEventBus'

const STEP_NAMES: Record<GridStep, string> = {
  e: '1/8',
  e3: '1/8 triplets',
  s: '1/16',
  s3: '1/16 triplets',
  t: '1/32',
}
const STROKES: Record<HitStrength, string> = { ghost: 'Ghost', normal: 'Normal', accent: 'Accent' }

const { canUndo } = undoAvailability
const step = ref<GridStep>('s')
const strength = ref<HitStrength>('normal')
const shown = ref(layoutModeState.compact ? 1 : 2)
const start = ref(0)
const message = ref('')

const trackId = computed(() => selectionState.cursor.trackId)
const voiceId = computed(() => selectionState.cursor.voiceId)
const barCount = computed(() => Song.measures[trackId.value]?.length ?? 0)
const drumMap = computed(() => drumMapOf(trackId.value))
/** Highest line first, as in the tab. */
const rows = computed(() => [...(drumMap.value ?? [])].reverse())

const blocks = computed(() =>
  Array.from({ length: Math.max(0, Math.min(shown.value, barCount.value - start.value)) }, (_, i) => start.value + i),
)
const ticksOf = (blockId: number) => {
  const meta = Song.measureMeta[blockId]
  return meta ? (meta.numerator * 64) / meta.denominator : 64
}
const barsLabel = computed(() =>
  blocks.value.length > 1 ? `Bars ${start.value + 1}–${start.value + blocks.value.length}` : `Bar ${start.value + 1}`,
)

/** Triplets only where whole groups fill the bars. */
const stepChoices = computed(() =>
  (Object.keys(GRID_STEPS) as GridStep[]).filter((one) => blocks.value.every((id) => stepFitsBar(GRID_STEPS[one], ticksOf(id)))),
)
const activeStep = computed<GridStep>(() => (stepChoices.value.includes(step.value) ? step.value : (stepChoices.value.at(-1) ?? 't')))
const stepTicks = computed(() => GRID_STEPS[activeStep.value])
const grids = computed(() =>
  blocks.value.map((blockId) => drumGridOf({ trackId: trackId.value, blockId, voiceId: voiceId.value }, stepTicks.value)),
)
const offGrid = computed(() => grids.value.some((grid) => grid.offGrid))

interface Column {
  key: string
  blockId: number
  step: number
  /** What the ruler says: the bar, then its beats. */
  tick: string
  startsBar: boolean
  startsBeat: boolean
}
const columns = computed<Column[]>(() =>
  grids.value.flatMap((grid, i) => {
    const blockId = blocks.value[i]
    const beat = 64 / (Song.measureMeta[blockId]?.denominator ?? 4) / stepTicks.value
    // (beats shorter than a step: every step)
    const perBeat = Math.max(1, Math.round(beat))
    return grid.hits.map((_, at) => ({
      key: `${blockId}:${at}`,
      blockId,
      step: at,
      tick: at % perBeat === 0 ? (at === 0 && blocks.value.length > 1 ? `${blockId + 1}.1` : String(at / perBeat + 1)) : '',
      startsBar: at === 0 && i > 0,
      startsBeat: at % perBeat === 0,
    }))
  }),
)
const gapClass = (cell: Column) => ({ 'is-bar': cell.startsBar, 'is-beat': cell.startsBeat })

// --- Painting: a press and everything dragged over is one undo step ----------

interface Stroke {
  /** What the cells become; null: off. */
  strength: HitStrength | null
  cells: Map<string, GridCell>
  last: { row: number; column: number }
}
const stroke = ref<Stroke | null>(null)
const keyOf = ({ blockId, step: at }: { blockId: number; step: number }, midi: number) => `${blockId}:${at}:${midi}`

function written(cell: Column, midi: number): HitStrength | null {
  return grids.value[cell.blockId - start.value]?.hits[cell.step]?.get(midi) ?? null
}
/** How hard a cell is hit, with the stroke being drawn. */
function stateOf(cell: Column, midi: number): HitStrength | null {
  return stroke.value?.cells.has(keyOf(cell, midi)) ? stroke.value.strength : written(cell, midi)
}
/** A press on a hit as hard as the chosen stroke takes it out; any other press sets it. */
const strokeFor = (row: number, column: number) =>
  written(columns.value[column], rows.value[row]) === strength.value ? null : strength.value

function cellAt(event: PointerEvent): { row: number; column: number } | null {
  const element = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>('.drum-grid-cell')
  return element ? { row: Number(element.dataset.row), column: Number(element.dataset.column) } : null
}

function paint(row: number, column: number) {
  const cell = columns.value[column]
  const midi = rows.value[row]
  stroke.value?.cells.set(keyOf(cell, midi), { blockId: cell.blockId, step: cell.step, midi })
}

function startStroke(event: PointerEvent) {
  const at = event.button === 0 ? cellAt(event) : null
  if (at == null) return
  stroke.value = { strength: strokeFor(at.row, at.column), cells: new Map(), last: at }
  paint(at.row, at.column)
  // so that letting go outside the grid still ends the stroke
  ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
}

function moveStroke(event: PointerEvent) {
  const at = stroke.value && cellAt(event)
  if (stroke.value == null || at == null) return
  const { last } = stroke.value
  // a fast drag along a row skips cells: take them along
  if (at.row === last.row) {
    const [from, to] = [Math.min(at.column, last.column), Math.max(at.column, last.column)]
    for (let column = from; column <= to; column += 1) paint(at.row, column)
  } else paint(at.row, at.column)
  stroke.value.last = at
}

/** The click that follows a stroke is not another one. */
let painted = false
function endStroke() {
  const done = stroke.value
  if (done == null) return
  painted = true
  setTimeout(() => (painted = false))
  commit([...done.cells.values()], done.strength)
  stroke.value = null
  Object.assign(focus, done.last)
}

function commit(cells: readonly GridCell[], to: HitStrength | null) {
  message.value = ''
  setDrumGridCells({ trackId: trackId.value, voiceId: voiceId.value }, stepTicks.value, cells, to)
}

/** Enter, Space and screen readers press a cell without a pointer. */
function onClick(row: number, column: number) {
  if (painted) return
  const { blockId, step: at } = columns.value[column]
  commit([{ blockId, step: at, midi: rows.value[row] }], strokeFor(row, column))
}

function cellLabel(cell: Column, midi: number): string {
  const hit = written(cell, midi)
  const bar = blocks.value.length > 1 ? `bar ${cell.blockId + 1}, ` : ''
  return `${drumName(midi)}, ${bar}step ${cell.step + 1}${hit ? `, ${STROKES[hit].toLowerCase()}` : ''}`
}

// --- Keyboard: one Tab stop, arrows move, 1 2 3 choose the stroke -------------

const focus = reactive({ row: 0, column: 0 })
watch([rows, columns], () => {
  focus.row = Math.min(focus.row, Math.max(0, rows.value.length - 1))
  focus.column = Math.min(focus.column, Math.max(0, columns.value.length - 1))
})

function onGridKey(event: KeyboardEvent) {
  const target = event.target as HTMLElement
  if (!target.classList.contains('drum-grid-cell') || event.ctrlKey || event.metaKey || event.altKey) return
  const moves: Record<string, [row: number, column: number]> = {
    ArrowUp: [-1, 0],
    ArrowDown: [1, 0],
    ArrowLeft: [0, -1],
    ArrowRight: [0, 1],
    Home: [0, -columns.value.length],
    End: [0, columns.value.length],
  }
  const stroke = ({ 1: 'ghost', 2: 'normal', 3: 'accent' } as const)[event.key as '1' | '2' | '3']
  const move = moves[event.key]
  if (move == null && stroke == null) return
  event.preventDefault()
  event.stopPropagation()
  if (stroke) {
    strength.value = stroke
    return
  }
  const clamp = (value: number, count: number) => Math.max(0, Math.min(count - 1, value))
  focus.row = clamp(focus.row + move[0], rows.value.length)
  focus.column = clamp(focus.column + move[1], columns.value.length)
  const grid = event.currentTarget as HTMLElement
  void nextTick(() =>
    grid.querySelector<HTMLElement>(`[data-row="${focus.row}"][data-column="${focus.column}"]`)?.focus(),
  )
}

// --- Which bars --------------------------------------------------------------

function goTo(target: number) {
  const first = Math.max(0, Math.min(barCount.value - 1, target))
  const { trackId: track, voiceId: voice, string } = selectionState.cursor
  start.value = first
  typedEventBus.emit('navigation.setClickedPos', { trackId: track, blockId: first, voiceId: voice, beatId: 0, string })
}

// The grid follows the cursor when it leaves the bars shown.
watch(
  () => [selectionState.cursor.blockId, trackId.value, shown.value] as const,
  ([blockId]) => {
    if (blockId < start.value || blockId >= start.value + shown.value) start.value = blockId
  },
  { immediate: true },
)
/** Other bars come with the steps they are written in; the user's choice stays where it fits. */
function chooseStep() {
  const bars = blocks.value.map((blockId) => ({
    beats: Song.measures[trackId.value]?.[blockId]?.[voiceId.value] ?? [],
    barTicks: ticksOf(blockId),
  }))
  const fits = grids.value.every((grid) => !grid.offGrid)
  if (fits && activeStep.value !== 'e') return
  const found = fittingStep(bars)
  // eighths are too coarse to write a groove in
  if (found != null) step.value = found === 'e' ? 's' : found
}
watch(
  () => [isDialogOpen(DIALOGS.DRUM_GRID.id), trackId.value, start.value, shown.value] as const,
  ([open]) => {
    message.value = ''
    if (open && drumMap.value != null) chooseStep()
  },
  { immediate: true },
)
/** Opens ready to write: in the grid, not in the name field. */
watch(
  () => isDialogOpen(DIALOGS.DRUM_GRID.id),
  async (open) => {
    if (!open || layoutModeState.compact) return
    await nextTick()
    document.querySelector<HTMLElement>('#drumGridModal .drum-grid-cell[tabindex="0"]')?.focus({ preventScroll: true })
  },
  { immediate: true },
)

// --- My grooves ----------------------------------------------------------------

const grooveName = ref('')
const hint = computed(() => (canSave.value ? 'Press or drag to paint. Each stroke is one undo step.' : 'Bars with hits between the steps or in several time signatures can’t be saved.'))
const canSave = computed(() => {
  const meters = new Set(blocks.value.map((id) => `${Song.measureMeta[id]?.numerator}/${Song.measureMeta[id]?.denominator}`))
  return meters.size === 1 && !offGrid.value
})
async function save() {
  const { numerator, denominator, bpm } = Song.measureMeta[start.value]
  const bars = grids.value.map((grid) => grid.hits)
  const { saveMyGroove } = await import('../services/grooves/myGrooves')
  const groove = saveMyGroove(grooveName.value, `${numerator}/${denominator}`, bars, bpm ?? Song.bpm)
  message.value = groove
    ? `“${groove.name}” is under My grooves in the Grooves window, in this browser.`
    : 'This browser does not let the page store anything, so the groove could not be kept.'
  if (groove) grooveName.value = ''
}
</script>

<style scoped>
.drum-grid {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
}
.drum-grid-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.drum-grid-title {
  min-width: 72px;
  color: var(--color-text);
  font-size: 13px;
  font-weight: 600;
  text-align: center;
}
.drum-grid-nav {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border: 1px solid var(--color-border);
  border-radius: 6px;
  background: var(--color-surface-sunken);
  color: var(--color-text);
  cursor: pointer;
}
.drum-grid-nav:disabled {
  color: var(--color-text-faint);
  cursor: default;
}
.drum-grid-field {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 0;
  color: var(--color-text-muted);
  font-size: 12px;
}
.drum-grid-field select {
  height: 28px;
  padding-left: 6px;
  border: 1px solid var(--color-border);
  border-radius: 6px;
  background: var(--color-field);
  color: var(--color-text);
}
.drum-grid-strokes {
  display: flex;
  overflow: hidden;
  border: 1px solid var(--color-border);
  border-radius: 6px;
}
.drum-grid-strokes label {
  display: flex;
  align-items: center;
  gap: 6px;
  height: 26px;
  margin: 0;
  padding: 0 9px;
  color: var(--color-text);
  font-size: 12px;
  cursor: pointer;
}
.drum-grid-strokes label.is-on {
  background: var(--color-accent-soft);
  color: var(--color-on-accent-soft);
  font-weight: 600;
}
.drum-grid-strokes label:focus-within {
  outline: 2px solid var(--color-accent);
  outline-offset: -2px;
}
.drum-grid-sample {
  position: relative;
  width: 12px;
  height: 12px;
  border-radius: 3px;
}
.drum-grid-warning {
  margin: 0;
  padding: 6px 8px;
  border-radius: 6px;
  background: var(--color-accent-soft);
  color: var(--color-on-accent-soft);
  font-size: 12px;
}
.drum-grid-scroll {
  overflow-x: auto;
  padding-bottom: 4px;
  user-select: none;
}
.drum-grid-ruler,
.drum-grid-row {
  display: flex;
  min-width: max-content;
}
.drum-grid-tick {
  flex: 1 0 20px;
  max-width: 34px;
  margin: 0 1px;
  color: var(--color-text-muted);
  font-size: 11px;
  white-space: nowrap;
}
.drum-grid-corner,
.drum-grid-head {
  position: sticky;
  left: 0;
  z-index: 1;
  display: flex;
  flex: none;
  align-items: center;
  width: 132px;
  background: var(--color-surface);
}
.drum-grid-drum {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  height: 22px;
  margin: 0;
  padding: 0 4px;
  border: none;
  border-radius: 4px;
  background: none;
  color: var(--color-text);
  font-size: 12px;
  text-align: left;
  cursor: pointer;
}
.drum-grid-drum:hover {
  background: var(--color-hover);
}
.drum-grid-label {
  min-width: 26px;
  color: var(--color-accent);
  font-weight: 700;
}
.drum-grid-name {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.drum-grid-cell {
  position: relative;
  flex: 1 0 20px;
  max-width: 34px;
  height: 22px;
  margin: 1px;
  padding: 0;
  border: 1px solid var(--color-border);
  border-radius: 4px;
  background: var(--color-surface-sunken);
  cursor: pointer;
  touch-action: none;
}
.is-beat {
  margin-left: 5px;
}
.is-bar {
  margin-left: 16px;
}
.drum-grid-cell.is-beat {
  border-color: var(--color-border-strong);
}
@media (hover: hover) {
  .drum-grid-cell:hover {
    border-color: var(--color-accent);
  }
}
/* Ghost: a small dot. Normal: filled. Accent: filled with a bar on top. */
.drum-grid-cell--ghost::after {
  position: absolute;
  inset: 32%;
  border-radius: 2px;
  background: var(--color-accent);
  content: '';
}
.drum-grid-sample.drum-grid-cell--ghost {
  border: 1px solid var(--color-border-strong);
}
.drum-grid-cell.drum-grid-cell--ghost,
.drum-grid-cell.drum-grid-cell--normal,
.drum-grid-cell.drum-grid-cell--accent {
  border-color: var(--color-accent);
}
.drum-grid-cell--normal,
.drum-grid-cell--accent {
  background: var(--color-accent);
}
.drum-grid-cell--accent::after {
  position: absolute;
  inset: 15% 15% auto;
  height: 22%;
  border-radius: 1px;
  background: var(--color-on-accent);
  content: '';
}
.drum-grid-cell:focus-visible,
.drum-grid-drum:focus-visible,
.drum-grid-nav:focus-visible {
  z-index: 1;
  outline: 2px solid var(--color-accent);
  outline-offset: 1px;
}
.drum-grid-save {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  color: var(--color-text-muted);
  font-size: 12px;
}
.drum-grid-save label {
  margin: 0;
}
.drum-grid-save input {
  flex: 1 1 120px;
  min-width: 0;
  max-width: 220px;
  height: 28px;
  padding: 0 8px;
  border: 1px solid var(--color-border);
  border-radius: 6px;
  background: var(--color-field);
  color: var(--color-text);
}
.drum-grid-hint {
  margin: 0;
  color: var(--color-text-muted);
  font-size: 12px;
}
.drum-grid-link {
  flex: none;
  margin-left: auto;
  border: none;
  background: none;
  color: var(--color-accent);
  font-size: 12px;
  cursor: pointer;
}
@media (max-width: 899px) {
  /* A bar of sixteenths fits a phone without scrolling. */
  .drum-grid-corner,
  .drum-grid-head {
    width: 34px;
  }
  .drum-grid-name {
    display: none;
  }
  .drum-grid-drum {
    height: 30px;
  }
  .drum-grid-tick,
  .drum-grid-cell {
    flex-basis: 15px;
  }
  .drum-grid-cell {
    height: 28px;
  }
  .is-beat {
    margin-left: 3px;
  }
}
</style>

<style>
/* Two bars side by side need more than the shared dialog maximum (420 px). */
@media (min-width: 900px) {
  #drumGridModal.modal {
    width: max-content;
    max-width: min(1040px, calc(100vw - 32px));
  }
}
</style>
