<template>
  <div
    ref="scroller"
    class="fretboard"
    :class="{ 'fretboard--input': input, 'fretboard--nut-right': nut === 'right', 'fretboard--zoomed': zoom > 1 }"
    :style="boardStyle"
  >
    <div class="fretboard__neck">
      <div class="fretboard__inlays" aria-hidden="true">
        <span v-for="column in columns" :key="column.neckFret" class="fretboard__inlay-cell">
          <span v-for="dot in column.inlays" :key="dot" class="fretboard__inlay"></span>
        </span>
      </div>
      <div
        v-for="row in rows"
        :key="row.string"
        class="fretboard__string"
        :class="{ 'is-wound': row.wound, 'is-selected': input && row.string === selectedString, 'is-sounding': soundingStrings.has(row.string) }"
        :style="{ '--gauge': `${row.gauge}px` }"
        :data-string="row.string"
      >
        <template v-for="(column, index) in columns" :key="column.neckFret">
          <button
            v-if="input"
            type="button"
            class="fretboard__cell"
            :data-column="index"
            :data-fret="column.tabFret"
            :aria-label="`String ${row.label}, fret ${column.tabFret}`"
            @click="emit('pick', row.string, column.tabFret)"
          >
            <span v-if="markAt(row.string, index)" class="fretboard__mark" :class="{ 'is-current': markAt(row.string, index)?.current }">
              {{ column.tabFret }}
            </span>
          </button>
          <div v-else class="fretboard__cell" :data-column="index">
            <span v-if="capoColumn === index" class="fretboard__capo" aria-hidden="true"></span>
            <!-- out of the Tab order: dozens of dots, and the keyboard enters frets by typing -->
            <button v-if="markAt(row.string, index)?.scale" type="button" tabindex="-1" class="fretboard__mark fretboard__mark--scale"
              :class="{ 'is-root': markAt(row.string, index)?.scale === 'root' }"
              :data-string="row.string" :data-fret="column.neckFret"
              :aria-label="`Enter ${markAt(row.string, index)?.label ?? 'this note'}: string ${row.label}, fret ${column.tabFret}`"
              @click="emit('pick', row.string, column.tabFret)">{{ markAt(row.string, index)?.label }}</button>
            <span v-else-if="markAt(row.string, index)" class="fretboard__mark"
              :class="markAt(row.string, index)?.ahead ? `fretboard__mark--ahead fretboard__mark--ahead${markAt(row.string, index)?.ahead}` : 'guitarNoteMarker'"
              :data-string="row.string" :data-fret="column.neckFret"></span>
          </div>
        </template>
      </div>
    </div>
    <div v-if="input" class="fretboard__numbers" aria-hidden="true">
      <span v-for="column in columns" :key="column.neckFret">{{ column.tabFret }}</span>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { stringLine } from '../utils/tabStrings'
import { columnOfNeckFret, fretboardColumns, fretWidths, woundStrings, type FretboardMark } from '../utils/fretboard'

/**
 * A guitar neck in the DOM, highest string on top like the tab. Shows marks (sounding notes,
 * the beat at the cursor); in `input` mode every position is a button that emits
 * `pick(string, tabFret)`, the columns count from the capo and the board scrolls sideways.
 */
const props = withDefaults(defineProps<{
  numStrings: number
  capo?: number
  /** Side the nut is drawn on. */
  nut?: 'left' | 'right'
  input?: boolean
  marks?: readonly FretboardMark[]
  /** Input mode: the cursor's string, highlighted. */
  selectedString?: number | null
  /** Input mode: scrolled into view when it changes. */
  focusNeckFret?: number | null
  /** Display mode: the neck is this many times as wide as the board and scrolls sideways. */
  zoom?: number
  /** Zoomed: the lowest and highest fret to keep in view. */
  focusSpan?: readonly [number, number] | null
}>(), {
  capo: 0,
  nut: 'left',
  input: false,
  marks: () => [],
  selectedString: null,
  focusNeckFret: null,
  zoom: 1,
  focusSpan: null,
})

const emit = defineEmits<{ pick: [string: number, tabFret: number] }>()

const strings = computed(() => Math.max(2, props.numStrings))
const capo = computed(() => Math.max(0, props.capo))
const columns = computed(() => fretboardColumns(capo.value, props.input))

/** Top to bottom as drawn; lower strings are thicker. */
const rows = computed(() => {
  const count = strings.value
  return Array.from({ length: count }, (_, string) => string)
    .sort((a, b) => stringLine(a, count) - stringLine(b, count))
    .map((string) => ({ string, label: count - string, gauge: 1 + ((count - 1 - string) / (count - 1)) * 2.4, wound: string < woundStrings(count) }))
})

// a scale dot lies under everything else
const rank = (mark: FretboardMark) => (mark.scale ? -10 : mark.ahead ? -mark.ahead : 0)

const marksByPosition = computed(() => {
  const map = new Map<string, FretboardMark>()
  for (const mark of props.marks) {
    const column = columnOfNeckFret(mark.neckFret, capo.value, props.input)
    if (column < 0) continue
    const key = `${mark.string}:${column}`
    // a sounding note wins over a next beat's ring at the same place, a nearer ring over a farther
    const there = map.get(key)
    if (there && rank(there) >= rank(mark)) continue
    map.set(key, mark)
  }
  return map
})
const soundingStrings = computed(() => new Set(props.input ? [] : props.marks.filter((mark) => !mark.ahead && !mark.scale).map((mark) => mark.string)))

function markAt(string: number, column: number): FretboardMark | undefined {
  return marksByPosition.value.get(`${string}:${column}`)
}

/** The capo is drawn on the neck only when the board counts from the nut. */
const capoColumn = computed(() => (props.input || capo.value === 0 ? -1 : columnOfNeckFret(capo.value, capo.value, false)))

const boardStyle = computed(() => ({
  '--fretboard-zoom': props.zoom,
  // the phone's input board keeps equal columns: every fret is a touch target
  '--fretboard-tracks': props.input
    ? `repeat(${columns.value.length - 1}, var(--fretboard-fret))`
    : fretWidths(columns.value.length - 1).map((width) => `minmax(0, ${width.toFixed(3)}fr)`).join(' '),
  '--fretboard-row': props.input ? `${Math.round(Math.min(38, Math.max(28, 192 / strings.value)))}px` : '1fr',
}))

const scroller = ref<HTMLElement | null>(null)

/** Brings frets into view (only if they aren't), centred. */
function revealFrets(span: readonly [number, number] | null, behavior: ScrollBehavior = 'auto'): void {
  const board = scroller.value
  if (!board || span == null) return
  const boxes = span.map((neckFret) => {
    const column = columnOfNeckFret(neckFret, capo.value, props.input)
    return board.querySelector(`.fretboard__cell[data-column="${column}"]`)?.getBoundingClientRect()
  })
  if (boxes[0] == null || boxes[1] == null) return
  const view = board.getBoundingClientRect()
  const left = Math.min(boxes[0].left, boxes[1].left)
  const right = Math.max(boxes[0].right, boxes[1].right)
  if (left >= view.left && right <= view.right) return
  board.scrollTo({ left: board.scrollLeft + (left + right) / 2 - (view.left + view.right) / 2, behavior })
}

const focusFrets = computed<readonly [number, number] | null>(() => {
  if (props.input) return props.focusNeckFret == null ? null : [props.focusNeckFret, props.focusNeckFret]
  return props.zoom > 1 ? props.focusSpan : null
})
const calm = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
// by its frets: every beat makes a new span
watch(
  () => focusFrets.value?.join(),
  () => nextTick(() => revealFrets(focusFrets.value, props.input || calm() ? 'auto' : 'smooth')),
)
onMounted(() => revealFrets(focusFrets.value))
</script>

<style scoped>
.fretboard {
  --fretboard-open: 0.6fr;
  position: relative;
  width: 100%;
  height: 100%;
  overflow: hidden;
  /* Rosewood: fine pores along the neck over slow changes of tone. */
  background:
    repeating-linear-gradient(0.4deg, transparent 0 3px, color-mix(in srgb, var(--gray-1000) 22%, transparent) 3px 4px, transparent 4px 9px),
    repeating-linear-gradient(-0.3deg, transparent 0 11px, color-mix(in srgb, var(--wood-600) 26%, transparent) 11px 13px, transparent 13px 23px),
    linear-gradient(90deg, var(--wood-800), var(--wood-700) 22%, color-mix(in srgb, var(--wood-800) 85%, var(--gray-1000)) 47%, var(--wood-700) 74%, var(--wood-800));
  user-select: none;
}

.fretboard--input {
  --fretboard-open: 40px;
  --fretboard-fret: 52px;
  height: auto;
  overflow-x: auto;
  overflow-y: hidden;
  border-radius: 10px;
  overscroll-behavior-x: contain;
  scrollbar-width: thin;
  touch-action: pan-x;
}

.fretboard__neck,
.fretboard__numbers {
  /* The nut side is chosen by writing direction; borders use logical sides so they follow. */
  direction: ltr;
}

.fretboard--nut-right .fretboard__neck,
.fretboard--nut-right .fretboard__numbers {
  direction: rtl;
}

.fretboard__neck {
  position: relative;
  display: flex;
  flex-direction: column;
  justify-content: space-evenly;
  width: max-content;
  min-width: 100%;
  height: 100%;
  padding: 4px 0;
  box-sizing: border-box;
  /* cream binding along both edges, the board rounding off towards them */
  box-shadow:
    inset 0 2px 0 var(--wood-100),
    inset 0 -2px 0 var(--wood-100),
    inset 0 0 14px 0 color-mix(in srgb, var(--gray-1000) 70%, transparent);
}

.fretboard--input .fretboard__neck {
  height: auto;
}

.fretboard__string,
.fretboard__inlays,
.fretboard__numbers {
  display: grid;
  grid-template-columns: var(--fretboard-open) var(--fretboard-tracks);
}

.fretboard__string {
  position: relative;
  flex: 1 1 0;
  min-height: 0;
}

.fretboard--input .fretboard__string {
  flex: 0 0 var(--fretboard-row);
}

.fretboard__string.is-selected {
  background: color-mix(in srgb, var(--color-accent) 22%, transparent);
}

/* The string itself, across the whole row. */
.fretboard__string::before {
  content: '';
  position: absolute;
  inset-inline: 0;
  top: calc(50% - var(--gauge) / 2);
  height: var(--gauge);
  /* a plain steel string: round, so lit from above, with its shadow on the wood */
  background: linear-gradient(to bottom, var(--steel-100), var(--steel-300) 45%, var(--steel-600));
  box-shadow: 0 2px 2px color-mix(in srgb, var(--gray-1000) 55%, transparent);
  pointer-events: none;
  z-index: 1;
}

/* Wound with bronze wire. */
.fretboard__string.is-wound::before {
  background:
    repeating-linear-gradient(100deg, transparent 0 1px, color-mix(in srgb, var(--gray-1000) 38%, transparent) 1px 2px),
    linear-gradient(to bottom, var(--string-300), var(--string-400) 45%, var(--string-600));
}

/* A sounding string swings: a soft blur either side of it. */
.fretboard__string.is-sounding::before {
  box-shadow:
    0 0 3px 1px color-mix(in srgb, var(--steel-100) 60%, transparent),
    0 2px 2px color-mix(in srgb, var(--gray-1000) 55%, transparent);
}

.fretboard__inlays {
  position: absolute;
  inset: 0;
  pointer-events: none;
}

.fretboard__inlay-cell {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: space-evenly;
  padding: 18% 0;
}

.fretboard__inlay-cell:not(:has(.fretboard__inlay:nth-child(2))) {
  justify-content: center;
}

.fretboard__inlay {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  /* mother-of-pearl */
  background: conic-gradient(from 40deg, var(--gray-50), var(--steel-300), var(--ivory-50), var(--gray-350), var(--ivory-200), var(--gray-50));
  box-shadow: 0 0 0 1px color-mix(in srgb, var(--gray-1000) 45%, transparent);
  opacity: 0.9;
}

.fretboard__cell {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  min-width: 0;
  min-height: 0;
  margin: 0;
  padding: 0;
  border: 0;
  border-radius: 0;
  background: transparent;
  color: inherit;
  font: inherit;
}

/* The fret wire (a pseudo-element, so global button borders can't hide it). */
.fretboard__cell::after {
  content: '';
  position: absolute;
  inset-block: 0;
  inset-inline-end: 0;
  width: 3px;
  background: linear-gradient(90deg, var(--steel-600), var(--steel-100) 45%, var(--steel-600));
  box-shadow: 1px 0 2px color-mix(in srgb, var(--gray-1000) 45%, transparent);
  pointer-events: none;
}

/* Beyond the nut (made of bone) the headstock starts. */
.fretboard__cell:first-child {
  background: color-mix(in srgb, var(--wood-500) 22%, transparent);
}

.fretboard__cell:first-child::after {
  width: 6px;
  background: linear-gradient(90deg, var(--ivory-200), var(--ivory-50) 40%, var(--wood-300));
}

button.fretboard__cell {
  cursor: pointer;
  touch-action: pan-x;
  -webkit-tap-highlight-color: transparent;
}

button.fretboard__cell:active {
  background: color-mix(in srgb, var(--color-accent) 35%, transparent);
}

button.fretboard__cell:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: -2px;
}

.fretboard__mark {
  position: relative;
  z-index: 2;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 12px;
  height: 12px;
  border-radius: 50%;
  background: var(--red-300);
  box-shadow: 0 1px 3px color-mix(in srgb, var(--gray-1000) 60%, transparent);
  pointer-events: none;
}

.fretboard__mark--ahead {
  background: transparent;
  box-shadow: inset 0 0 0 2px var(--red-300);
}

.fretboard__mark--ahead2 {
  opacity: 0.45;
}

/* Scale and arpeggio overlay: a button, so a click enters that note at the cursor. */
.fretboard__mark--scale {
  width: 16px;
  height: 16px;
  padding: 0;
  border: 0;
  background: color-mix(in srgb, var(--gray-250) 55%, transparent);
  color: var(--gray-1000);
  font: 600 9px/1 var(--font-ui);
  pointer-events: auto;
  cursor: pointer;
}

/* The practice dock on a phone: part of the neck, the rest a swipe away. */
.fretboard--zoomed {
  overflow-x: auto;
  overscroll-behavior-x: contain;
  scrollbar-width: none;
  /* two fingers zoom (PracticeDock.vue) */
  touch-action: pan-x;
}

.fretboard--zoomed .fretboard__neck {
  width: calc(100% * var(--fretboard-zoom));
}

/* Narrow frets high up the neck would cut the dots. */
.layout-compact .fretboard:not(.fretboard--input, .fretboard--zoomed) .fretboard__inlay {
  width: 7px;
  height: 7px;
}

/* Phones: 25 columns on a narrow neck leave no room for letters. */
.layout-compact .fretboard:not(.fretboard--zoomed) .fretboard__mark--scale {
  width: 9px;
  height: 9px;
  font-size: 0;
}

.fretboard__mark--scale.is-root {
  background: var(--amber-400);
}

.fretboard__mark--scale:hover {
  box-shadow: 0 0 0 2px var(--amber-400);
}

.fretboard__mark--scale:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 1px;
}

.fretboard--input .fretboard__mark {
  width: 26px;
  height: 26px;
  background: var(--gray-250);
  color: var(--gray-1000);
  font-size: 13px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.fretboard--input .fretboard__mark.is-current {
  background: var(--color-accent);
  color: var(--color-on-accent);
}

.fretboard__capo {
  position: absolute;
  inset-block: -4px;
  inset-inline-end: 4px;
  width: 9px;
  border-radius: 3px;
  background: linear-gradient(90deg, var(--gray-900), var(--gray-600) 40%, var(--gray-850));
  box-shadow: 0 2px 4px color-mix(in srgb, var(--gray-1000) 60%, transparent);
  z-index: 2;
}

.fretboard__numbers {
  width: max-content;
  min-width: 100%;
  padding: 2px 0 4px;
  background: var(--color-surface-raised);
  color: var(--color-text-muted);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  text-align: center;
}
</style>
