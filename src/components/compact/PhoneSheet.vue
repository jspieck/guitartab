<template>
  <!-- The phone's one sheet: half or full height from below, a panel from the right when the phone
       is held sideways. Its header drags it to full, half or closed. -->
  <Teleport to="body">
    <Transition name="phone-sheet" appear @after-leave="emit('closed')">
      <div v-if="open" class="phone-sheet-layer phone-ui">
        <!-- Closes on click, and only for a tap that started here: the click the browser sends after
             the long-press that opened the note sheet doesn't close it again. -->
        <div class="phone-sheet-backdrop" @pointerdown="backdropPressed = true" @click="onBackdropClick" />
        <div
          :id="sheetId"
          ref="root"
          class="phone-sheet"
          :class="{ 'is-dragged': dragged }"
          role="dialog"
          aria-modal="true"
          :aria-labelledby="`${sheetId}Title`"
          tabindex="-1"
          :style="{ '--sheet-offset': `${offset}px`, '--sheet-rest': `${restOffset}px` }"
          @keydown="onKeydown"
        >
          <div class="phone-sheet__header" @pointerdown="startDrag">
            <h2 :id="`${sheetId}Title`" class="phone-sheet__title">
              {{ title }}
              <small v-if="subtitle">{{ subtitle }}</small>
            </h2>
            <button type="button" class="phone-icon-button phone-sheet__close" aria-label="Close" @click="emit('close')">
              <AppIcon name="close" :size="20" />
            </button>
          </div>
          <div class="phone-sheet__body"><slot /></div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref, watch } from 'vue'
import '../../assets/css/phone.css'
import AppIcon from '../AppIcon.vue'
import { phoneShellState } from '../../stores/phoneShellState'
import { wrapTabFocus } from '../../services/a11y/focusable'
import { dragEnd } from './sheetDrag'

const props = withDefaults(
  defineProps<{
    sheetId: string
    title: string
    subtitle?: string
    open?: boolean
    /** Opens at full height instead of half. */
    full?: boolean
  }>(),
  { subtitle: undefined, open: true },
)
/** `close`: the user wants it closed. `closed`: it has slid out. */
const emit = defineEmits<{ close: []; closed: [] }>()

const root = ref<HTMLElement | null>(null)
/** px the sheet is pushed off the screen: 0 is full height. */
const offset = ref(0)
/** Where it rests: the body's end keeps that much room, so its last line can be scrolled up. */
const restOffset = ref(0)
const dragged = ref(false)
let backdropPressed = false
let returnFocus: HTMLElement | null = null

/** Half height; a side panel has only one size. */
const half = () => (phoneShellState.landscape ? 0 : Math.round(window.innerHeight * 0.4))

function rest(at: number): void {
  offset.value = restOffset.value = at
}

watch(
  () => props.open,
  async (open) => {
    if (!open) {
      stopDrag()
      if (root.value?.contains(document.activeElement)) returnFocus?.focus({ preventScroll: true })
      return
    }
    const focused = document.activeElement
    returnFocus = focused instanceof HTMLElement && focused !== document.body ? focused : null
    backdropPressed = false
    rest(props.full ? 0 : half())
    await nextTick()
    root.value?.focus({ preventScroll: true })
  },
  { immediate: true },
)
// Another sheet's content in the same frame (Song → Save as), or the phone was turned.
watch(
  () => [props.sheetId, phoneShellState.landscape],
  async () => {
    rest(props.full ? 0 : half())
    await nextTick()
    // The tapped entry went with the old content; without focus, Escape wouldn't arrive here.
    if (props.open && !root.value?.contains(document.activeElement)) root.value?.focus({ preventScroll: true })
  },
)

function onBackdropClick(): void {
  if (backdropPressed) emit('close')
  backdropPressed = false
}

function onKeydown(event: KeyboardEvent): void {
  if (event.defaultPrevented) return
  if (event.key === 'Escape') {
    event.preventDefault()
    emit('close')
  } else if (event.key === 'Tab' && root.value && wrapTabFocus(root.value, event.shiftKey)) {
    event.preventDefault()
  }
}

let stopDrag = () => {}
function startDrag(event: PointerEvent): void {
  if (event.button !== 0 || (event.target as Element).closest('button')) return
  stopDrag()
  const header = event.currentTarget as HTMLElement
  const sideways = phoneShellState.landscape
  const along = (at: PointerEvent) => (sideways ? at.clientX : at.clientY)
  const from = along(event)
  const startOffset = offset.value
  let last = from
  let lastTime = event.timeStamp
  let speed = 0
  header.setPointerCapture(event.pointerId)
  const move = (moved: PointerEvent) => {
    const now = along(moved)
    speed = (now - last) / Math.max(1, moved.timeStamp - lastTime)
    last = now
    lastTime = moved.timeStamp
    dragged.value = true
    offset.value = Math.max(0, startOffset + now - from)
  }
  const finish = (up: PointerEvent) => {
    const size = sideways ? root.value!.offsetWidth : root.value!.offsetHeight
    const end = dragEnd({
      travelled: last - from,
      offset: offset.value,
      // A finger that rested before lifting doesn't throw the sheet.
      speed: up.timeStamp - lastTime > 80 ? 0 : speed,
      half: half(),
      size,
    })
    stopDrag()
    if (up.type === 'pointercancel') rest(startOffset)
    else if (end === 'close') emit('close')
    else rest(end === 'full' ? 0 : half())
  }
  stopDrag = () => {
    header.removeEventListener('pointermove', move)
    header.removeEventListener('pointerup', finish)
    header.removeEventListener('pointercancel', finish)
    dragged.value = false
    stopDrag = () => {}
  }
  header.addEventListener('pointermove', move)
  header.addEventListener('pointerup', finish)
  header.addEventListener('pointercancel', finish)
}

onBeforeUnmount(() => {
  stopDrag()
  if (root.value?.contains(document.activeElement)) returnFocus?.focus({ preventScroll: true })
})
</script>
