<template>
  <!-- The song as a guitar neck: bars are frets, the binding has the sections' colours, a loop is
       held by two capos. Drag to move through the song, tap a section to loop it. -->
  <section id="songNeck" class="song-neck phone-ui" aria-label="Song timeline">
    <div v-if="labels.length > 0" class="song-neck__labels">
      <button
        v-for="label in labels"
        :key="label.startBlock"
        type="button"
        class="song-neck__section"
        :aria-pressed="isLooped(label)"
        :aria-label="`Loop ${label.text || 'section'}, bars ${label.startBlock + 1} to ${label.endBlock}`"
        :data-section="label.startBlock"
        :style="{ left: `${label.left}px`, minWidth: `${label.width}px` }"
        @click="toggleSection(label.startBlock)"
      >
        <span class="song-neck__section-name"><i :style="{ background: sectionColour(label) }" />{{ label.text }}</span>
      </button>
    </div>
    <div
      ref="neckRef"
      class="song-neck__hit"
      role="slider"
      tabindex="0"
      aria-label="Position in the song"
      aria-valuemin="1"
      :aria-valuemax="bars"
      :aria-valuenow="bar + 1"
      :aria-valuetext="`Bar ${bar + 1} of ${bars}${current?.text ? `, ${current.text}` : ''}`"
      @pointerdown="startDrag"
      @keydown="onKeydown"
    >
      <div class="song-neck__neck">
        <i v-for="string in 4" :key="`string-${string}`" class="song-neck__string" :style="{ top: `${5 + string * 5.8}px` }" />
        <template v-for="fret in frets" :key="fret.fret">
          <i class="song-neck__fret" :style="{ left: percent(fret.at) }" />
          <i v-if="fret.inlays === 1" class="song-neck__inlay" :style="{ left: percent(fret.middle), top: '19px' }" />
          <template v-else-if="fret.inlays === 2">
            <i class="song-neck__inlay" :style="{ left: percent(fret.middle), top: '13px' }" />
            <i class="song-neck__inlay" :style="{ left: percent(fret.middle), top: '26px' }" />
          </template>
        </template>
        <i class="song-neck__nut" />
        <i
          v-for="section in sections"
          :key="`binding-${section.startBlock}`"
          class="song-neck__binding"
          :style="{ left: percent(section.startBlock), width: percent(section.endBlock - section.startBlock), background: sectionColour(section) }"
        />
        <template v-if="loop">
          <i class="song-neck__shade" :style="{ left: 0, width: percent(loop[0]) }" />
          <i class="song-neck__shade" :style="{ left: percent(loop[1]), right: 0 }" />
          <i class="song-neck__capo" data-edge="start" :style="{ left: percent(loop[0]) }" />
          <i class="song-neck__capo" data-edge="end" :style="{ left: percent(loop[1]) }" />
        </template>
        <i ref="headRef" class="song-neck__playhead" />
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { playbackLoopState } from '../../stores/playbackLoopState'
import { playbackTransportState } from '../../stores/playbackTransportState'
import { songState } from '../../stores/songState'
import playback from '../../services/playback'
import { goToBar, toggleSection } from '../../services/phoneTransport'
import { isSectionLooped, loopBars } from '../../services/sectionLoops'
import { markerSections, type MarkerSection } from '../../utils/markerSections'
import { dragCapo, neckFrets, neckPosition, placeSectionLabels } from '../../utils/songNeck'

const neckRef = ref<HTMLElement | null>(null)
const headRef = ref<HTMLElement | null>(null)
const width = ref(0)
/** What a finger is moving right now: the loop under a capo, or the bar the playhead is held at. */
const draggedLoop = ref<[number, number] | null>(null)
const draggedBar = ref<number | null>(null)

const bars = computed(() => Math.max(1, songState.measureMeta.length))
const sections = computed(() => markerSections(songState.measureMeta))
const frets = computed(() => neckFrets(bars.value))
const bar = computed(() => Math.min(bars.value - 1, draggedBar.value ?? playbackTransportState.blockId))
const current = computed(() => sections.value.find((section) => bar.value >= section.startBlock && bar.value < section.endBlock))
const isLooped = (section: MarkerSection) => isSectionLooped(section.startBlock, section.endBlock)
const labels = computed(() => {
  const looped = sections.value.filter(isLooped)
  const first = [...looped, ...(current.value ? [current.value] : [])].map((section) => section.startBlock)
  return width.value > 0 ? placeSectionLabels(sections.value, bars.value, width.value, first) : []
})

/** A bar's length in whole notes. */
const barLength = (blockId: number) => {
  const meta = songState.measureMeta[blockId]
  return meta ? meta.numerator / meta.denominator : 1
}
/** How far into the song `wholes` into a bar is, in bars. */
const place = (blockId: number, wholes: number) => blockId + Math.min(1, Math.max(0, wholes / barLength(blockId)))

const loop = computed<[number, number] | null>(() => {
  if (draggedLoop.value) return draggedLoop.value
  const { active, startBlock, startRatio, endBlock, endRatio } = playbackLoopState
  return active ? [place(startBlock, startRatio), place(endBlock, endRatio)] : null
})

const percent = (position: number) => `${(position / bars.value) * 100}%`

function sectionColour(section: MarkerSection): string | undefined {
  const colour = songState.measureMeta[section.startBlock]?.marker?.color
  return colour ? `rgb(${colour.red}, ${colour.green}, ${colour.blue})` : undefined
}

// The playhead moves outside Vue's rendering: a frame loop while the song plays.
let frame = 0
function position(): number {
  if (draggedBar.value != null) return draggedBar.value
  if (playbackTransportState.isPlaying) {
    const { blockId, positionInBlock } = playback.songPosition()
    return place(blockId, positionInBlock)
  }
  // published in ticks, 64 to a whole note
  return place(playbackTransportState.blockId, playbackTransportState.positionInBlock / 64)
}
function placeHead(): void {
  const x = (Math.min(bars.value, position()) / bars.value) * width.value
  if (headRef.value) headRef.value.style.transform = `translateX(${x.toFixed(1)}px)`
}
function follow(): void {
  placeHead()
  frame = playbackTransportState.isPlaying ? requestAnimationFrame(follow) : 0
}
watch(
  () => [
    playbackTransportState.isPlaying,
    playbackTransportState.blockId,
    playbackTransportState.positionInBlock,
    draggedBar.value,
    bars.value,
    width.value,
  ],
  () => {
    if (frame === 0) follow()
  },
  { flush: 'post' },
)

function positionAt(event: PointerEvent): number {
  const rect = neckRef.value!.getBoundingClientRect()
  return neckPosition(event.clientX - rect.left, rect.width, bars.value)
}

let stopDrag = () => {}
function startDrag(event: PointerEvent): void {
  if (event.button !== 0) return
  stopDrag()
  const target = neckRef.value!
  const edge = (event.target as HTMLElement).dataset.edge as 'start' | 'end' | undefined
  target.setPointerCapture(event.pointerId)
  const move = (moved: PointerEvent) => {
    const at = positionAt(moved)
    if (edge && loop.value) draggedLoop.value = dragCapo(loop.value, edge, at, bars.value)
    else draggedBar.value = Math.min(bars.value - 1, Math.floor(at))
  }
  const finish = (up: PointerEvent) => {
    const [heldLoop, heldBar] = [draggedLoop.value, draggedBar.value]
    stopDrag()
    if (up.type === 'pointercancel') return
    if (heldLoop) loopBars(heldLoop[0], heldLoop[1] - 1)
    else if (heldBar != null) goToBar(heldBar)
  }
  stopDrag = () => {
    target.removeEventListener('pointermove', move)
    target.removeEventListener('pointerup', finish)
    target.removeEventListener('pointercancel', finish)
    draggedLoop.value = null
    draggedBar.value = null
    stopDrag = () => {}
  }
  target.addEventListener('pointermove', move)
  target.addEventListener('pointerup', finish)
  target.addEventListener('pointercancel', finish)
  // A capo only moves with the finger; the neck jumps to it.
  if (!edge) move(event)
}

const KEY_STEPS: Record<string, number> = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 4, PageDown: -4 }
function onKeydown(event: KeyboardEvent): void {
  const target =
    event.key === 'Home' ? 0 : event.key === 'End' ? bars.value - 1 : event.key in KEY_STEPS ? bar.value + KEY_STEPS[event.key] : null
  if (target == null) return
  event.preventDefault()
  goToBar(target)
}

let observer: ResizeObserver | null = null
onMounted(() => {
  observer = new ResizeObserver(([entry]) => (width.value = entry.contentRect.width))
  observer.observe(neckRef.value!)
  follow()
})
onBeforeUnmount(() => {
  observer?.disconnect()
  cancelAnimationFrame(frame)
  stopDrag()
})
</script>
