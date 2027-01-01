<template>
  <!-- One row of keys that scrolls sideways; its right edge fades while there is more. -->
  <div ref="strip" class="pad-strip" :class="{ 'pad-strip--more': more }" @scroll.passive="measure">
    <slot />
  </div>
</template>

<script setup lang="ts">
import { nextTick, onMounted, ref, watch } from 'vue'

/** The key (`data-action`) that has to be in sight: the note length at the cursor. */
const props = defineProps<{ shown: string | null }>()

const FADE_PX = 28
const strip = ref<HTMLElement | null>(null)

const more = ref(false)
function measure(): void {
  const row = strip.value
  if (row != null) more.value = row.scrollLeft + row.clientWidth < row.scrollWidth - 4
}

function reveal(): void {
  const row = strip.value
  const key = row?.querySelector<HTMLElement>(`[data-action="${props.shown}"]`)
  if (row == null || key == null) return
  const left = key.offsetLeft - row.offsetLeft
  if (left < row.scrollLeft) row.scrollLeft = left
  // …and clear of the fading edge.
  else if (left + key.offsetWidth + FADE_PX > row.scrollLeft + row.clientWidth)
    row.scrollLeft = left + key.offsetWidth + FADE_PX - row.clientWidth
}

watch(() => props.shown, () => void nextTick(reveal))
onMounted(() => {
  reveal()
  measure()
})
</script>

<style scoped>
.pad-strip {
  display: flex;
  flex: 1;
  gap: 6px;
  min-width: 0;
  overflow-x: auto;
  overscroll-behavior-x: contain;
  scrollbar-width: none;
}

.pad-strip--more {
  -webkit-mask-image: linear-gradient(to right, var(--color-text) calc(100% - 28px), transparent);
  mask-image: linear-gradient(to right, var(--color-text) calc(100% - 28px), transparent);
}

.pad-strip::-webkit-scrollbar {
  display: none;
}

.pad-strip > :deep(.phone-key) {
  flex: 0 0 46px;
}
</style>
