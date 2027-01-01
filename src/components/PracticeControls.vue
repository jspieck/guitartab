<template>
  <div class="practice-controls" @keydown.esc="trainerOpen = false">
    <label class="practice-controls__speed" data-tip="Playback speed">
      <span class="practice-controls__sr">Playback speed</span>
      <select id="playbackSpeed" class="tb-pill" :value="practiceState.playbackRate" @change="onSpeedChange">
        <option v-for="rate in speedOptions" :key="rate" :value="rate">{{ formatPercent(rate) }}</option>
      </select>
    </label>

    <button
      id="metronomeToggle"
      type="button"
      class="tb-button"
      :class="{ 'is-pressed': practiceState.metronome }"
      :aria-pressed="practiceState.metronome"
      aria-label="Metronome"
      data-tip="Metronome"
      @click="practiceState.metronome = !practiceState.metronome"
    >
      <AppIcon name="metronome" />
    </button>

    <div ref="trainerRef" class="tb-menu">
      <button
        id="speedTrainerToggle"
        type="button"
        class="tb-pill"
        :class="{ 'is-pressed': practiceState.countIn || practiceState.trainer || practiceState.bigBeat }"
        :aria-expanded="trainerOpen"
        aria-haspopup="dialog"
        data-tip="Count-in, loop, speed trainer, play along"
        @click="toggleTrainer"
      >
        Practice
        <AppIcon name="chevron-down" :size="14" />
      </button>
    </div>
    <!-- The toolbar clips its overflow, so the popover is rendered at the end of <body>. -->
    <Teleport to="body">
      <div
        v-if="trainerOpen"
        ref="popoverRef"
        class="practice-controls__popover"
        role="dialog"
        aria-label="Practice options"
        :style="popoverStyle"
        @keydown.esc="trainerOpen = false"
      >
        <PracticeOptions count-in @listen="trainerOpen = false" />
      </div>
    </Teleport>
  </div>
</template>

<script setup lang="ts">
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, ref } from 'vue'
import { practiceState, setPlaybackRate } from '../stores/practiceState'
import AppIcon from './AppIcon.vue'
// only shown with the popover open: kept out of the startup toolbar chunk
const PracticeOptions = defineAsyncComponent(() => import('./practice/PracticeOptions.vue'))

const BASE_SPEEDS = [0.25, 0.4, 0.5, 0.6, 0.7, 0.75, 0.8, 0.85, 0.9, 0.95, 1, 1.1, 1.25, 1.5]

const trainerOpen = ref(false)
const trainerRef = ref<HTMLElement | null>(null)
const popoverRef = ref<HTMLElement | null>(null)
const popoverStyle = ref<Record<string, string>>({})

// The trainer can produce speeds between the presets; keep the current one selectable.
const speedOptions = computed(() => [...new Set([...BASE_SPEEDS, practiceState.playbackRate])].sort((a, b) => a - b))

function formatPercent(rate: number): string {
  return `${Math.round(rate * 100)} %`
}

function toggleTrainer(): void {
  if (!trainerOpen.value) {
    const rect = trainerRef.value?.getBoundingClientRect()
    popoverStyle.value = rect ? { top: `${rect.bottom + 6}px`, left: `${Math.max(8, rect.right - 290)}px` } : {}
  }
  trainerOpen.value = !trainerOpen.value
}

function onSpeedChange(event: Event): void {
  setPlaybackRate(Number((event.target as HTMLSelectElement).value))
}

function onPointerDown(event: PointerEvent): void {
  const target = event.target as Node
  if (trainerOpen.value && !trainerRef.value?.contains(target) && !popoverRef.value?.contains(target)) {
    trainerOpen.value = false
  }
}

onMounted(() => document.addEventListener('pointerdown', onPointerDown))
onBeforeUnmount(() => document.removeEventListener('pointerdown', onPointerDown))
</script>

<style scoped>
.practice-controls {
  display: flex;
  align-items: center;
  gap: 2px;
}

.practice-controls__sr {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
}

.practice-controls__speed {
  margin-right: 2px;
}

.practice-controls__popover {
  position: fixed;
  z-index: 1000;
  width: 290px;
  max-height: calc(100vh - 80px);
  overflow-y: auto;
  padding: 8px 10px;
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
