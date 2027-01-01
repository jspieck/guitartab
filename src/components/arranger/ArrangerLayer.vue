<template>
  <div ref="layer" class="arranger-layer">
    <div
      v-for="(section, index) in sections"
      :key="index"
      class="seq-section"
      :class="{
        'seq-section--lead': section.leadIn,
        'seq-section--dragged': drag?.section.startBlock === section.startBlock && drag.mode === 'move',
        'seq-section--looped': looped(section),
      }"
      :style="blockStyle(section)"
      :data-section="section.startBlock"
      @pointerdown="begin($event, section)"
      @mousedown.stop
      @click.capture="onClickCapture"
      @contextmenu.prevent="openMenu($event, section.startBlock)"
    >
      <button
        type="button"
        class="beatText"
        :class="{ 'beatText--looped': looped(section) }"
        :data-block="section.startBlock"
        :aria-pressed="looped(section)"
        :aria-label="`${sectionName(section)}, bars ${section.startBlock + 1} to ${section.endBlock}: loop`"
        v-hint="`${sectionName(section)}: click to loop · drag to move, with Alt to copy · right-click for more`"
        @click.stop="toggleLoop(section)"
        @keydown="onKeyDown($event, section)"
      >
        <span>{{ sectionName(section) }}</span>
      </button>
      <button
        v-if="widthOf(section) >= 54"
        type="button"
        class="seq-section__menu"
        aria-haspopup="menu"
        :aria-expanded="menu?.start === section.startBlock"
        :aria-label="`${sectionName(section)}, bar ${section.startBlock + 1}: section menu`"
        v-hint="'Rename, duplicate, move, resize or delete this section'"
        @pointerdown.stop
        @click.stop="openMenu($event, section.startBlock)"
      >
        <AppIcon name="more" />
      </button>
      <span
        class="seq-section__edge"
        v-hint="'Drag to make the section longer or shorter'"
        @pointerdown.stop="begin($event, section, true)"
        @click.stop
      ></span>
    </div>
    <!-- the borders go on through the track rows -->
    <span
      v-for="section in sections"
      :key="`line${section.startBlock}`"
      class="seq-section__line"
      :style="{ ...colors(section), left: `${section.startBlock * barWidth}px`, height: `${height}px` }"
    ></span>
    <NotePreview v-if="barWidth >= PREVIEW_FROM && scroller" :bars="bars" :bar-width="barWidth" :top="tracksTop" :scroller="scroller" />
    <!-- bars a track is silent in (the section menu) -->
    <span v-for="mute in mutes" :key="`${mute.trackId}:${mute.start}`" class="seq-mute" :data-muted-track="mute.trackId"
      :style="{ left: `${mute.start * barWidth}px`, width: `${(mute.end - mute.start) * barWidth}px`, top: `${tracksTop + mute.trackId * 30}px` }"></span>
    <SequencerZoom />
    <span v-if="dropMark" class="seq-section__drop" :style="dropMark.style">
      <span class="seq-section__dropText" :class="{ 'seq-section__dropText--left': dropMark.left }">{{ dropMark.text }}</span>
    </span>
    <SectionMenu v-if="menu" :key="menu.start" :start-block="menu.start" :anchor="menu.anchor" :x="menu.x" @close="menu = null" @moved="focusBlock" />
    <ArrangeMenu v-if="sequencerState.arrangeMenu" :anchor="sequencerState.arrangeMenu" @close="sequencerState.arrangeMenu = null" />
  </div>
</template>

<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, ref } from 'vue'
import AppIcon from '../AppIcon.vue'
import { vHint } from '../../composables/vHint'
import { songState } from '../../stores/songState'
import { sequencerState } from '../../stores/sequencerState'
import { playbackLoopState } from '../../stores/playbackLoopState'
import { sectionName, songSections, type SongSection } from '../../services/arranger/songSections'
import { sectionStyle } from '../../services/arranger/sectionColors'
import { isSectionLooped, loopBars, toggleSectionLoop } from '../../services/sectionLoops'
import { clearRange } from '../../services/editor/rangeSelection'
import { typedEventBus } from '../../utils/typedEventBus'
import { PREVIEW_FROM } from './sequencerZoom'
import SequencerZoom from './SequencerZoom.vue'
import { useSectionDrag, type SectionDrag } from './useSectionDrag'

/**
 * The song's sections as blocks on the sequencer's bars (Big win 53), and the menus that
 * arrange them. Mounted in the master row (Sequencer.vue); it draws nothing for a song without
 * markers.
 */
const props = defineProps<{ bars: number; barWidth: number; /** down to the last track */ height: number }>()

const SectionMenu = defineAsyncComponent(() => import('./SectionMenu.vue'))
const NotePreview = defineAsyncComponent(() => import('./NotePreview.vue'))
const ArrangeMenu = defineAsyncComponent(() => import('./ArrangeMenu.vue'))
const sectionTools = () => import('../../services/arranger/sectionCommands')

const layer = ref<HTMLElement | null>(null)
const menu = ref<{ start: number; anchor: HTMLElement; x?: number } | null>(null)

// another song decides anew whether it shows its chord line
const onSongLoaded = () => (sequencerState.chordRow = null)
typedEventBus.on('song-loaded', onSongLoaded)
onBeforeUnmount(() => typedEventBus.off('song-loaded', onSongLoaded))

const sections = computed(() => songSections(songState.measureMeta))

const colors = (section: SongSection) =>
  section.leadIn
    ? { '--section': 'var(--section-1)', '--section-text': 'var(--gray-0)' }
    : sectionStyle(section.text, songState.measureMeta[section.startBlock]?.marker?.color)

const widthOf = (section: SongSection) => (section.endBlock - section.startBlock) * props.barWidth

const blockStyle = (section: SongSection) => ({
  ...colors(section),
  left: `${section.startBlock * props.barWidth}px`,
  width: `${widthOf(section)}px`,
})

function looped(section: SongSection): boolean {
  void playbackLoopState.active
  return isSectionLooped(section.startBlock, section.endBlock)
}

function toggleLoop(section: SongSection): void {
  if (!section.leadIn) toggleSectionLoop(section.startBlock)
  else if (looped(section)) clearRange()
  else loopBars(section.startBlock, section.endBlock - 1)
}

// --- Dragging --------------------------------------------------------------------------------

const { drag, begin, clickSuppressed } = useSectionDrag({
  sections: () => sections.value,
  barWidth: () => props.barWidth,
  end: () => props.bars * props.barWidth,
  scroller: () => layer.value?.closest<HTMLElement>('#sequencerMainBody') ?? null,
  drop: (result) => void drop(result),
})

async function drop({ section, mode, to, length }: SectionDrag): Promise<void> {
  const tools = await sectionTools()
  if (mode === 'resize') tools.resizeSection(section.startBlock, length)
  else if (to == null) return
  else if (mode === 'copy') tools.duplicateSection(section.startBlock, to)
  else tools.moveSection(section.startBlock, to)
}

function onClickCapture(event: MouseEvent): void {
  if (!clickSuppressed()) return
  event.stopPropagation()
  event.preventDefault()
}

const barsText = (count: number) => (count === 1 ? '1 bar' : `${count} bars`)

// --- The rows below ---------------------------------------------------------------------------

/** Where the track rows start. */
const tracksTop = computed(() => props.height - songState.tracks.length * 30)
const scroller = computed(() => layer.value?.closest<HTMLElement>('#sequencerMainBody') ?? null)

/** Runs of muted bars, per track. */
const mutes = computed(() =>
  songState.tracks.flatMap((track, trackId) => {
    const runs: { trackId: number; start: number; end: number }[] = []
    for (const bar of track.mutedBars ?? []) {
      const last = runs.at(-1)
      if (last?.end === bar) last.end += 1
      else if (bar < props.bars) runs.push({ trackId, start: bar, end: bar + 1 })
    }
    return runs
  }),
)

/** The line where the dragged block would land, or the edge being pulled. */
const dropMark = computed(() => {
  const now = drag.value
  if (now == null) return null
  const name = sectionName(now.section)
  if (now.mode === 'resize') {
    const at = now.section.startBlock + now.length
    return { style: { left: `${at * props.barWidth}px`, height: `${props.height}px` }, text: barsText(now.length), left: false }
  }
  if (now.to == null) return null
  return {
    style: { left: `${now.to * props.barWidth}px`, height: `${props.height}px` },
    text: `${now.mode === 'copy' ? 'Copy' : 'Move'} ${name} here`,
    // at the song's end the text would make the grid wider
    left: now.to > props.bars / 2,
  }
})

// --- Menu and keys ---------------------------------------------------------------------------

function openMenu(event: MouseEvent, start: number): void {
  const anchor = event.currentTarget as HTMLElement
  const pointer = event.type === 'contextmenu' && event.clientX > 0
  // a menu hanging on the block itself gives the focus back to its name
  const block = anchor.querySelector<HTMLElement>('.beatText') ?? anchor
  const reopen = menu.value?.start !== start || pointer
  menu.value = null
  if (reopen) void nextTick(() => (menu.value = { start, anchor: block, x: pointer ? event.clientX : undefined }))
}

function focusBlock(start: number | null): void {
  void nextTick(() => {
    if (start != null) layer.value?.querySelector<HTMLElement>(`.beatText[data-block="${start}"]`)?.focus()
  })
}

/** Alt+←/→ moves the section, Alt+Shift+←/→ changes its length, the menu keys open the menu. */
function onKeyDown(event: KeyboardEvent, section: SongSection): void {
  const step = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0
  const start = section.startBlock
  if (event.altKey && step !== 0) {
    event.preventDefault()
    event.stopPropagation()
    void sectionTools().then((tools) => {
      if (event.shiftKey) {
        tools.resizeSection(start, section.endBlock - start + step)
        focusBlock(start)
      } else focusBlock(tools.moveSectionBy(start, step as -1 | 1))
    })
  }
}
</script>

<style>
/* Not scoped: the blocks' look goes with .beatText in sequencer.scss. */
.arranger-layer {
  position: absolute;
  top: 0;
  left: 0;
  z-index: 2;
}

.seq-mute {
  position: absolute;
  height: 30px;
  background: repeating-linear-gradient(
    135deg,
    var(--seq-muted) 0 4px,
    color-mix(in srgb, var(--seq-muted) 70%, transparent) 4px 8px
  );
  pointer-events: none;
}

.seq-section {
  position: absolute;
  top: 0;
  box-sizing: border-box;
  display: flex;
  height: 30px;
  /* the gap between two blocks is the sheet's colour: no border needed */
  border-right: 2px solid var(--seq-cell);
  border-radius: 4px;
  background: var(--section);
  color: var(--section-text);
  cursor: grab;
  user-select: none;
}

.seq-section--lead {
  opacity: 0.85;
}

.seq-section--dragged {
  opacity: 0.45;
  cursor: grabbing;
}

.seq-section--looped {
  box-shadow: inset 0 -3px 0 var(--section-text);
}

/* The name stays readable while its section scrolls by. */
.seq-section .beatText {
  position: sticky;
  left: 0;
  flex: 0 1 auto;
  min-width: 0;
  max-width: none;
  height: 30px;
  padding: 0 6px;
  border-radius: 4px;
  background: none;
  color: inherit;
  font-size: var(--text-sm);
  line-height: 30px;
  text-align: left;
  box-shadow: none;
}

.seq-section .beatText:hover {
  border: 0;
  text-decoration: underline;
}

.seq-section .beatText:focus-visible {
  outline: 2px solid var(--section-text);
  outline-offset: -3px;
}

.seq-section__menu {
  display: flex;
  flex: none;
  align-items: center;
  width: 20px;
  height: 30px;
  margin-left: auto;
  padding: 0;
  border: 0;
  border-radius: 4px;
  background: none;
  color: inherit;
  cursor: pointer;
}

.seq-section__menu svg {
  width: 16px;
  height: 16px;
}

.seq-section__menu:hover {
  background: color-mix(in srgb, var(--section-text) 22%, transparent);
}

.seq-section__menu:focus-visible {
  outline: 2px solid var(--section-text);
  outline-offset: -3px;
}

.seq-section__edge {
  position: absolute;
  top: 0;
  right: 0;
  z-index: 1;
  width: 8px;
  height: 30px;
  cursor: ew-resize;
}

.seq-section__edge:hover {
  background: color-mix(in srgb, var(--section-text) 45%, transparent);
}

.seq-section__line {
  position: absolute;
  top: 30px;
  width: 0;
  border-left: 1px solid var(--section);
  clip-path: inset(0 0 30px 0);
  opacity: 0.7;
  pointer-events: none;
}

.seq-section__drop {
  position: absolute;
  top: 0;
  z-index: 3;
  width: 2px;
  margin-left: -2px;
  background: var(--color-accent);
  pointer-events: none;
}

.seq-section__dropText {
  position: absolute;
  top: 32px;
  left: 2px;
  padding: 2px 6px;
  border-radius: 0 4px 4px 0;
  background: var(--color-accent);
  color: var(--color-on-accent);
  font-size: var(--text-sm);
  line-height: 1.4;
  white-space: nowrap;
}

.seq-section__dropText--left {
  right: 2px;
  left: auto;
  border-radius: 4px 0 0 4px;
}
</style>
