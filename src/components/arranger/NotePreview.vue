<template>
  <canvas ref="canvas" class="note-preview" aria-hidden="true" :style="{ top: `${top}px`, left: `${tile.left}px`, width: `${tile.width}px`, height: `${rows * ROW}px` }"></canvas>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, toRaw, watch } from 'vue'
import { songState } from '../../stores/songState'
import { renderVersionState } from '../../stores/renderVersionState'
import Settings from '../../stores/settingsState'
import { typedEventBus } from '../../utils/typedEventBus'
import { trackColor } from '../../utils/trackColors'
import { darkOn, pitchRange, previewNotes } from './notePreview'

/**
 * The tracks' notes in the sequencer's rows once the bars are zoomed wide enough (Big win 53):
 * one canvas over all rows, as wide as about two windows. It is drawn again when the view
 * leaves it, not on every scroll step, so long songs stay smooth.
 */
const props = defineProps<{ bars: number; barWidth: number; top: number; scroller: HTMLElement }>()

const ROW = 30
const canvas = ref<HTMLCanvasElement | null>(null)
const view = ref({ left: props.scroller.scrollLeft, width: props.scroller.clientWidth })
const rows = computed(() => songState.tracks.length)

/** The part drawn: whole steps of half a window, one window more than is seen. */
const tile = computed(() => {
  const step = Math.max(200, Math.ceil(view.value.width / 2))
  const left = Math.max(0, (Math.floor(view.value.left / step) - 1) * step)
  return { left, width: Math.min(step * 4 + step, props.bars * props.barWidth - left) }
})

let ranges: [number, number][] | null = null
let frame = 0
function redraw(): void {
  if (frame === 0) frame = requestAnimationFrame(draw)
}

function draw(): void {
  frame = 0
  const el = canvas.value
  const context = el?.getContext('2d')
  if (el == null || context == null) return
  const { left, width } = tile.value
  const scale = window.devicePixelRatio || 1
  el.width = Math.max(1, Math.round(width * scale))
  el.height = Math.max(1, rows.value * ROW * scale)
  context.scale(scale, scale)
  const song = toRaw(songState)
  ranges ??= song.tracks.map((_, trackId) => pitchRange(song, trackId))
  const styles = getComputedStyle(el)
  const [dark, light] = ['--gray-1000', '--gray-0'].map((name) => styles.getPropertyValue(name).trim())
  const first = Math.floor(left / props.barWidth)
  const end = Math.min(props.bars, Math.ceil((left + width) / props.barWidth))
  song.tracks.forEach((track, trackId) => {
    context.fillStyle = darkOn(trackColor(track, trackId)) ? dark : light
    for (let bar = first; bar < end; bar += 1)
      for (const note of previewNotes(song, trackId, bar, ranges![trackId])) {
        context.globalAlpha = note.muted ? 0.2 : 0.65
        context.fillRect(
          (bar + note.start) * props.barWidth - left + 1,
          trackId * ROW + 4 + (1 - note.height) * (ROW - 10.5),
          Math.max(1.5, note.length * props.barWidth - 1),
          2.5,
        )
      }
  })
}

const songChanged = () => {
  ranges = null
  redraw()
}
const look = () => (view.value = { left: props.scroller.scrollLeft, width: props.scroller.clientWidth })
watch([() => tile.value.left, () => tile.value.width, () => props.barWidth, () => props.bars], redraw)
watch([() => renderVersionState.song, rows, () => Settings.sequencerTrackColor], songChanged)
typedEventBus.on('song-data-changed', songChanged)
typedEventBus.on('song-loaded', songChanged)

let observer: ResizeObserver | null = null
onMounted(() => {
  props.scroller.addEventListener('scroll', look, { passive: true })
  observer = new ResizeObserver(look)
  observer.observe(props.scroller)
  redraw()
})
onBeforeUnmount(() => {
  cancelAnimationFrame(frame)
  observer?.disconnect()
  props.scroller.removeEventListener('scroll', look)
  typedEventBus.off('song-data-changed', songChanged)
  typedEventBus.off('song-loaded', songChanged)
})
</script>

<style scoped>
.note-preview {
  position: absolute;
  pointer-events: none;
}
</style>
