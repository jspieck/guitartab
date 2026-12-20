<template>
  <div class="recording-wave">
    <div
      ref="scroller"
      class="recording-wave__scroller"
      role="group"
      aria-label="Waveform of the recording with the song's bar lines"
      @scroll="draw"
    >
      <div class="recording-wave__content" :style="{ width: `${contentWidth}px` }">
        <canvas
          id="recordingWaveform"
          ref="canvas"
          class="recording-wave__canvas"
          :class="{ 'is-dragging': dragging != null, 'is-over-line': overLine }"
          @pointerdown="onPointerDown"
          @pointermove="onPointerMove"
          @pointerup="onPointerUp"
          @pointercancel="onPointerUp"
          @dblclick="onDoubleClick"
        ></canvas>
      </div>
    </div>
    <div class="recording-wave__zoom" role="group" aria-label="Zoom">
      <button type="button" class="modal-secondary-button" aria-label="Zoom out" :disabled="pixelsPerSecond <= minZoom + 0.01" @click="zoom(1 / 1.5)">−</button>
      <button type="button" class="modal-secondary-button" aria-label="Zoom in" :disabled="pixelsPerSecond >= MAX_ZOOM" @click="zoom(1.5)">+</button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { recordingLink } from '../../stores/recordingState'
import { recordingSession as session } from '../../stores/recordingSessionState'
import { peakBetween } from '../../utils/waveform'
import { barLines, goToBar, moveBar, playheadPosition, songEnd, unpinBar } from '../../services/recording/recordingSession'

/**
 * The recording's waveform with the song's bar lines on it (Big win 27). Drag a line to where
 * its bar starts in the recording (it becomes an anchor: the bars between anchors spread
 * evenly); double-click an anchor to let it go; click elsewhere to move the cursor (and
 * playback) to the bar playing there. Drawn on a canvas the width of the view; the scroller
 * underneath is as wide as the recording at the zoom.
 */

const HEIGHT = 120
const LABEL_HEIGHT = 16
const GRAB_PX = 6
const MAX_ZOOM = 400

const scroller = ref<HTMLElement | null>(null)
const canvas = ref<HTMLCanvasElement | null>(null)
const viewWidth = ref(560)
const pixelsPerSecond = ref(40)
const dragging = ref<number | null>(null)
const overLine = ref(false)
let pressed: { x: number; line: number | null } | null = null

const lines = computed(() => {
  void session.mapVersion
  return session.status === 'ready' ? barLines() : []
})

/** Seconds shown in all: the recording, and the song where it goes on past it. */
const totalSeconds = computed(() => {
  void session.mapVersion
  const duration = recordingLink.current?.duration ?? 0
  return Math.max(1, duration, session.status === 'ready' ? songEnd() : 0) + 1
})
const minZoom = computed(() => viewWidth.value / totalSeconds.value)
const contentWidth = computed(() => Math.max(viewWidth.value, totalSeconds.value * pixelsPerSecond.value))

function scrollLeft(): number {
  return scroller.value?.scrollLeft ?? 0
}

function timeAt(x: number): number {
  return (scrollLeft() + x) / pixelsPerSecond.value
}

function xOf(seconds: number): number {
  return seconds * pixelsPerSecond.value - scrollLeft()
}

function color(style: CSSStyleDeclaration, name: string): string {
  return style.getPropertyValue(name).trim()
}

interface Paint {
  g: CanvasRenderingContext2D
  style: CSSStyleDeclaration
  width: number
}

/** The canvas sized to the view, cleared; null before it is mounted. */
function prepare(): Paint | null {
  const element = canvas.value
  if (element == null) return null
  const ratio = window.devicePixelRatio || 1
  const width = viewWidth.value
  if (element.width !== Math.round(width * ratio)) {
    element.width = Math.round(width * ratio)
    element.height = Math.round(HEIGHT * ratio)
    element.style.width = `${width}px`
    element.style.height = `${HEIGHT}px`
  }
  const g = element.getContext('2d')
  if (g == null) return null
  g.setTransform(ratio, 0, 0, ratio, 0, 0)
  g.clearRect(0, 0, width, HEIGHT)
  return { g, style: getComputedStyle(element), width }
}

/** The recording on a lighter ground, its peaks around the middle. */
function drawWave({ g, style, width }: Paint): void {
  const waveHeight = HEIGHT - LABEL_HEIGHT
  const middle = LABEL_HEIGHT + waveHeight / 2
  g.fillStyle = color(style, '--color-surface-sunken')
  g.fillRect(0, 0, width, HEIGHT)
  const recordingEnd = Math.min(width, xOf(recordingLink.current?.duration ?? 0))
  const recordingStart = Math.max(0, xOf(0))
  g.fillStyle = color(style, '--color-field')
  g.fillRect(recordingStart, LABEL_HEIGHT, Math.max(0, recordingEnd - recordingStart), waveHeight)
  const peaks = session.peaks
  if (peaks == null) return
  g.fillStyle = color(style, '--color-text-muted')
  const step = 1 / pixelsPerSecond.value
  for (let x = Math.floor(recordingStart); x < recordingEnd; x += 1) {
    const from = timeAt(x)
    const half = Math.max(0.5, peakBetween(peaks, from, from + step) * (waveHeight / 2 - 2))
    g.fillRect(x, middle - half, 1, half * 2)
  }
}

/** Bar lines (anchors and the selected one stronger), with their numbers where there is room. */
function drawBarLines({ g, style, width }: Paint): void {
  const colours = {
    line: color(style, '--color-border-strong'),
    anchor: color(style, '--color-accent'),
    selected: color(style, '--color-accent-strong'),
    text: color(style, '--color-text'),
  }
  g.font = '11px system-ui, sans-serif'
  g.textBaseline = 'top'
  let lastLabel = -Infinity
  for (const line of lines.value) {
    const x = xOf(line.seconds)
    if (x < -40) continue
    if (x > width + 2) break
    const isSelected = line.index === session.selectedBar
    const strong = line.anchor || isSelected
    g.fillStyle = isSelected ? colours.selected : line.anchor ? colours.anchor : colours.line
    g.fillRect(Math.round(x) - (strong ? 1 : 0), LABEL_HEIGHT, strong ? 2 : 1, HEIGHT - LABEL_HEIGHT)
    if (x - lastLabel >= 22 || isSelected) {
      g.fillStyle = isSelected ? colours.selected : colours.text
      g.fillText(String(line.blockId + 1), x + 3, 2)
      lastLabel = x
    }
  }
}

let lastPlayhead: number | null = null

function draw(): void {
  const paint = prepare()
  if (paint == null) return
  drawWave(paint)
  drawBarLines(paint)
  if (lastPlayhead == null) return
  const x = xOf(lastPlayhead)
  if (x >= 0 && x <= paint.width) {
    paint.g.fillStyle = color(paint.style, '--color-danger')
    paint.g.fillRect(Math.round(x) - 1, 0, 2, HEIGHT)
  }
}

function nearestLine(x: number): number | null {
  let best: number | null = null
  let distance = GRAB_PX + 1
  for (const line of lines.value) {
    const d = Math.abs(xOf(line.seconds) - x)
    if (d < distance) {
      distance = d
      best = line.index
    }
  }
  return distance <= GRAB_PX ? best : null
}

function localX(event: PointerEvent | MouseEvent): number {
  return event.clientX - (canvas.value?.getBoundingClientRect().left ?? 0)
}

function onPointerDown(event: PointerEvent): void {
  if (event.button !== 0 || session.status !== 'ready') return
  const x = localX(event)
  pressed = { x, line: nearestLine(x) }
  if (pressed.line != null) {
    session.selectedBar = pressed.line
    canvas.value?.setPointerCapture(event.pointerId)
    draw()
  }
}

function onPointerMove(event: PointerEvent): void {
  const x = localX(event)
  if (pressed?.line != null && (dragging.value != null || Math.abs(x - pressed.x) > 2)) {
    dragging.value = pressed.line
    moveBar(pressed.line, timeAt(x))
    return
  }
  overLine.value = pressed == null && nearestLine(x) != null
}

function onPointerUp(event: PointerEvent): void {
  const was = pressed
  pressed = null
  if (dragging.value != null) {
    dragging.value = null
    return
  }
  if (was == null || was.line != null) return
  // a click on the waveform: the bar playing there
  const seconds = timeAt(localX(event))
  const bar = [...lines.value].reverse().find((line) => line.seconds <= seconds)
  if (bar != null) goToBar(bar.index)
}

function onDoubleClick(event: MouseEvent): void {
  const line = nearestLine(localX(event))
  if (line != null) unpinBar(line)
}

function zoom(factor: number): void {
  const element = scroller.value
  const centre = element == null ? 0 : timeAt(viewWidth.value / 2)
  pixelsPerSecond.value = Math.min(MAX_ZOOM, Math.max(minZoom.value, pixelsPerSecond.value * factor))
  requestAnimationFrame(() => {
    if (element != null) element.scrollLeft = centre * pixelsPerSecond.value - viewWidth.value / 2
    draw()
  })
}

/** Keeps a bar line in view (the selected one, after nudging it). */
function reveal(seconds: number): void {
  const element = scroller.value
  if (element == null) return
  const x = xOf(seconds)
  if (x < 20 || x > viewWidth.value - 20) element.scrollLeft = seconds * pixelsPerSecond.value - viewWidth.value / 3
}

let frame = 0
function animate(): void {
  const position = playheadPosition()
  if (position !== lastPlayhead) {
    lastPlayhead = position
    // follow the playhead while it plays
    if (position != null && dragging.value == null) {
      const x = xOf(position)
      if (x < 0 || x > viewWidth.value * 0.85) reveal(position)
    }
    draw()
  }
  frame = requestAnimationFrame(animate)
}

let observer: ResizeObserver | null = null

onMounted(() => {
  const element = scroller.value
  if (element != null) {
    viewWidth.value = element.clientWidth || 560
    // about 12 seconds in view to start with
    pixelsPerSecond.value = Math.max(minZoom.value, viewWidth.value / 12)
    observer = new ResizeObserver(() => {
      viewWidth.value = element.clientWidth || viewWidth.value
      draw()
    })
    observer.observe(element)
    const first = lines.value[0]
    if (first != null) element.scrollLeft = Math.max(0, first.seconds * pixelsPerSecond.value - 40)
  }
  draw()
  frame = requestAnimationFrame(animate)
})

onBeforeUnmount(() => {
  cancelAnimationFrame(frame)
  observer?.disconnect()
})

watch([lines, () => session.peaks, () => session.selectedBar, pixelsPerSecond, viewWidth], () => requestAnimationFrame(draw))

defineExpose({ reveal })
</script>

<style scoped>
.recording-wave {
  display: grid;
  gap: 4px;
}

.recording-wave__scroller {
  overflow-x: auto;
  overflow-y: hidden;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm, 4px);
}

.recording-wave__content {
  height: 120px;
}

.recording-wave__canvas {
  position: sticky;
  left: 0;
  display: block;
  cursor: pointer;
  touch-action: pan-x;
}

.recording-wave__canvas.is-over-line,
.recording-wave__canvas.is-dragging {
  cursor: ew-resize;
}

.recording-wave__zoom {
  display: flex;
  justify-content: flex-end;
  gap: 4px;
}

.recording-wave__zoom button {
  min-width: 32px;
}
</style>
