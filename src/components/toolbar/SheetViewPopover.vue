<template>
  <!-- The toolbar clips its overflow, so the popover is rendered at the end of <body>. -->
  <Teleport to="body">
    <div
      ref="popoverRef"
      class="view-switcher__popover"
      role="dialog"
      aria-label="Sheet view"
      :style="style"
      @keydown.esc.stop="emit('close', true)"
    >
      <SheetViewPanel />
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import SheetViewPanel from './SheetViewPanel.vue'

const props = defineProps<{ anchor: HTMLElement | null }>()
const emit = defineEmits<{ close: [refocus: boolean] }>()

const PANEL_WIDTH = 300

const popoverRef = ref<HTMLElement | null>(null)
const rect = props.anchor?.getBoundingClientRect()
const style = rect
  ? { top: `${rect.bottom + 6}px`, left: `${Math.min(Math.max(8, rect.left), window.innerWidth - PANEL_WIDTH - 8)}px` }
  : {}

/** A press outside the popover and its switcher closes it. */
function onPointerDown(event: PointerEvent): void {
  const target = event.target as Node
  if (!props.anchor?.contains(target) && !popoverRef.value?.contains(target)) emit('close', false)
}

onMounted(() => {
  document.addEventListener('pointerdown', onPointerDown)
  popoverRef.value?.querySelector<HTMLElement>('button:not(:disabled)')?.focus()
})
onBeforeUnmount(() => document.removeEventListener('pointerdown', onPointerDown))
</script>

<style scoped>
.view-switcher__popover {
  position: fixed;
  /* over the first-run card (1150): the user just opened it */
  z-index: 1160;
  width: 300px;
  max-height: calc(100vh - 80px);
  overflow-y: auto;
  padding: 10px 12px 12px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-surface);
  color: var(--color-text);
  font-family: var(--font-ui);
  font-size: var(--text-md);
  line-height: 1.4;
  box-shadow: var(--shadow-popover);
}
</style>
