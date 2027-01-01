<template>
  <!-- data-roving-toolbar: ←/→ go from chord to chord here instead of moving the tab's cursor. -->
  <div ref="row" class="chord-row" data-roving-toolbar role="group" aria-label="Chord line" tabindex="-1" :style="{ width: `${bars * barWidth}px` }"
    @click="onClick" @mousedown.stop @mouseup.stop @keydown="onKeyDown">
    <span v-if="spans.length === 0" class="chord-row__empty">Click a bar to write its chord</span>
    <button v-for="span in spans" :key="span.start" type="button" class="chord-block" :class="{ 'chord-block--silent': span.name === NO_CHORD }"
      :style="{ left: `${xOf(span.start)}px`, width: `${xOf(span.end) - xOf(span.start)}px` }" :data-at="span.start"
      :tabindex="span.start === stop ? 0 : -1" :aria-label="labelOf(span)" aria-haspopup="dialog" :title="span.name" @focus="stop = span.start">
      <span v-if="xOf(span.end) - xOf(span.start) >= 16" class="chord-block__name">{{ span.name }}<small v-if="barWidth >= 44 && degreeOf(span)">{{ degreeOf(span) }}</small></span>
      <span class="chord-block__edge" v-hint="'Drag to make the chord longer or shorter'" @pointerdown.stop="startResize($event, span)" @click.stop></span>
    </button>
    <span v-if="resizing" class="seq-section__drop" :style="{ left: `${xOf(resizing.end)}px`, height: '30px' }">
      <span class="seq-section__dropText">{{ beatsText(resizing.end - resizing.at) }}</span>
    </span>
    <SeqPopover v-if="chordRowState.pick && row" :key="popoverKey" role="dialog" label="Chord" :anchor="anchor" :x="chordRowState.pick.x" @close="chordRowState.pick = null">
      <ChordPicker :at="chordRowState.pick.at" @at="chordRowState.pick!.at = $event" @deleted="chordRowState.pick = null" />
    </SeqPopover>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import { vHint } from '../../composables/vHint'
import { songState } from '../../stores/songState'
import { setChordEnd } from '../../services/arranger/chordLineCommands'
import { keyAt } from '../../services/harmonyContext'
import { keyChords } from '../../services/jam/chordPalette'
import { barPosition, barStarts, chordSpans, NO_CHORD, type ChordSpan } from '../../utils/chordLine'
import { chordRowState } from './chordRowState'
import ChordPicker from './ChordPicker.vue'
import SeqPopover from './SeqPopover.vue'

/** The song's chord line on the sequencer's bars (Big win 53), above the tracks. */
const props = defineProps<{ bars: number; barWidth: number }>()

const row = ref<HTMLElement | null>(null)
const spans = computed(() => chordSpans(songState.measureMeta))
const starts = computed(() => barStarts(songState.measureMeta))

/** Ticks from the song's start to px: every bar is equally wide, whatever its length. */
function xOf(at: number): number {
  const { bar, tick } = barPosition(starts.value, at)
  return (bar + tick / (starts.value[bar + 1] - starts.value[bar])) * props.barWidth
}

const beatTicks = (bar: number) => 64 / (songState.measureMeta[bar]?.denominator ?? 4)

function beatsText(ticks: number): string {
  const count = Math.round((ticks / beatTicks(0)) * 100) / 100
  return count === 1 ? '1 beat' : `${count} beats`
}

/** The numeral in the key, for the chords that have one. */
function degreeOf({ name, start }: ChordSpan): string | undefined {
  const { diatonic, extra } = keyChords(keyAt(barPosition(starts.value, start).bar))
  return [...diatonic, ...extra].find((chord) => chord.name === name)?.degree
}

function labelOf(span: ChordSpan): string {
  const { bar } = barPosition(starts.value, span.start)
  return `${span.name === NO_CHORD ? 'No chord' : span.name}, bar ${bar + 1}, ${beatsText(span.end - span.start)}`
}

// --- Picking ---------------------------------------------------------------------------------

/** The Tab stop: the chord focused last, else the first. */
const focused = ref(-1)
const stop = computed({
  get: () => (spans.value.some(({ start }) => start === focused.value) ? focused.value : (spans.value[0]?.start ?? -1)),
  set: (at) => (focused.value = at),
})

const blockAt = (at: number | undefined) =>
  row.value?.querySelector<HTMLElement>(`.chord-block[data-at="${at}"]`) ?? null
const anchor = computed(() => blockAt(chordRowState.pick?.at) ?? row.value!)
/** Opened anew somewhere else, not while the beat of a new chord is chosen. */
const popoverKey = computed(() => chordRowState.pick?.x ?? 'keyboard')

/** Beats are wide enough to aim at. */
const beatsWide = (bar: number) =>
  (beatTicks(bar) / (starts.value[bar + 1] - starts.value[bar])) * props.barWidth >= 18

/** The song position under the pointer: a beat where beats can be aimed at, else the bar. */
function positionAt(clientX: number): number {
  const { left, width } = row.value!.getBoundingClientRect()
  const inBars = ((clientX - left) / width) * props.bars
  const bar = Math.min(props.bars - 1, Math.max(0, Math.floor(inBars)))
  const length = starts.value[bar + 1] - starts.value[bar]
  const beat = beatTicks(bar)
  return starts.value[bar] + (beatsWide(bar) ? Math.floor(((inBars - bar) * length) / beat) * beat : 0)
}

/**
 * A click on a chord in the bar it starts in edits it (the picker's beat buttons go on from
 * there); in a later bar, which it only carries on through, it writes a new chord.
 */
function onClick(event: MouseEvent): void {
  event.stopPropagation()
  if (suppressClick) return
  const target = event.target as HTMLElement
  const block = target.closest<HTMLElement>('.chord-block')
  const at = positionAt(event.clientX)
  if (block != null) {
    const own = Number(block.dataset.at)
    const startsInThisBar = own >= starts.value[barPosition(starts.value, at).bar]
    const fromKeyboard = event.detail === 0
    if (fromKeyboard || startsInThisBar || target.closest('.chord-block__name')) {
      chordRowState.pick = { at: own, x: fromKeyboard ? undefined : event.clientX }
      return
    }
  }
  chordRowState.pick = { at, x: event.clientX }
}

function onKeyDown(event: KeyboardEvent): void {
  const own = (event.target as HTMLElement).dataset.at
  const index = spans.value.findIndex(({ start }) => String(start) === own)
  const step = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0
  if (index < 0 || step === 0) return
  event.preventDefault()
  event.stopPropagation()
  if (event.altKey && event.shiftKey) {
    const { start, end } = spans.value[index]
    setChordEnd(start, Math.max(start + beatTicks(0), end + step * beatTicks(0)))
  } else if (!event.altKey) blockAt(spans.value[index + step]?.start)?.focus()
}

// --- Dragging a chord's end -------------------------------------------------------------------

const resizing = ref<{ at: number; end: number } | null>(null)

function snappedEnd(clientX: number, at: number): number {
  const { left, width } = row.value!.getBoundingClientRect()
  const inBars = Math.max(0, ((clientX - left) / width) * props.bars)
  const bar = Math.min(props.bars - 1, Math.floor(inBars))
  const length = starts.value[bar + 1] - starts.value[bar]
  const beat = beatTicks(bar)
  // beats too narrow to aim at: half bars (whole ones in odd time signatures)
  const narrow = (beat / length) * props.barWidth < 10
  const halves = Number.isInteger(length / beat / 2)
  const grid = narrow ? (halves ? length / 2 : length) : beat
  const tick = Math.min(length, Math.round(((inBars - bar) * length) / grid) * grid)
  return Math.max(at + beat, starts.value[bar] + tick)
}

/** The click that ends a drag. */
let suppressClick = false
let stopResize = () => {}

function startResize(event: PointerEvent, span: ChordSpan): void {
  if (event.button !== 0) return
  event.preventDefault()
  stopResize()
  const move = (e: PointerEvent) => (resizing.value = { at: span.start, end: snappedEnd(e.clientX, span.start) })
  const up = () => {
    const result = resizing.value
    stopResize()
    if (result == null) return
    suppressClick = true
    setTimeout(() => (suppressClick = false))
    setChordEnd(result.at, result.end)
  }
  const key = (e: KeyboardEvent) => {
    if (e.key !== 'Escape') return
    e.stopPropagation()
    stopResize()
  }
  stopResize = () => {
    resizing.value = null
    window.removeEventListener('pointermove', move)
    window.removeEventListener('pointerup', up)
    window.removeEventListener('keydown', key, true)
  }
  window.addEventListener('pointermove', move)
  window.addEventListener('pointerup', up)
  window.addEventListener('keydown', key, true)
}

onBeforeUnmount(() => {
  stopResize()
  chordRowState.pick = null
})
</script>

<style scoped>
.chord-row {
  position: relative;
  height: 30px;
  outline: none;
  cursor: pointer;
  /* a line per bar, as in the track rows */
  background: repeating-linear-gradient(
    to right,
    var(--seq-row-divider) 0 1px,
    transparent 1px var(--sequencer-bar-width)
  );
}

.chord-row__empty {
  position: sticky;
  left: 0;
  padding: 0 8px;
  color: var(--color-text-muted);
  font-size: var(--text-sm);
  pointer-events: none;
}

.chord-block {
  position: absolute;
  top: 3px;
  box-sizing: border-box;
  height: 24px;
  padding: 0;
  /* the gap to the next chord */
  border: 0;
  border-right: 2px solid var(--seq-cell);
  border-radius: 4px;
  background: var(--color-accent-soft);
  color: var(--color-on-accent-soft);
  font: inherit;
  font-size: var(--text-md);
  line-height: 24px;
  text-align: left;
  cursor: pointer;
}

.chord-block--silent {
  background: var(--color-surface-sunken);
  color: var(--color-text-muted);
  font-size: var(--text-sm);
}

.chord-block:hover {
  filter: brightness(0.96);
}

.chord-block:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: -2px;
}

.chord-block__name {
  position: sticky;
  left: 0;
  display: inline-block;
  box-sizing: border-box;
  max-width: 100%;
  padding: 0 4px;
  overflow: hidden;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
  vertical-align: top;
}

.chord-block__name small {
  margin-left: 5px;
  font-size: 11px;
  font-weight: 400;
}

.chord-block__edge {
  position: absolute;
  top: 0;
  right: 0;
  width: 7px;
  height: 24px;
  cursor: ew-resize;
  touch-action: none;
}

.chord-block__edge:hover {
  background: color-mix(in srgb, currentColor 35%, transparent);
}
</style>
