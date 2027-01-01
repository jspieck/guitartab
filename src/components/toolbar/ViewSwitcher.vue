<template>
  <!-- Track or score, always on the top bar; the chevron opens the score's tracks, order and spacing. -->
  <div ref="rootRef" class="view-switcher">
    <div class="toolbar__segmented view-switcher__modes" role="group" aria-label="Sheet layout">
      <button
        v-for="mode in MODES"
        :id="mode.id"
        :key="mode.id"
        type="button"
        class="tb-button view-switcher__mode"
        :class="{ 'is-pressed': scoreViewShown() === mode.score }"
        :aria-pressed="scoreViewShown() === mode.score"
        :disabled="mode.score && songState.tracks.length < 2"
        :data-tip="mode.tip"
        @click="setScoreView(mode.score)"
      >
        {{ mode.label }}
      </button>
    </div>
    <button
      id="sheetViewButton"
      type="button"
      class="tb-button view-switcher__more"
      :class="{ 'is-pressed': open }"
      :aria-expanded="open"
      aria-haspopup="dialog"
      aria-label="Score options: tracks, order, spacing"
      data-tip="Score: which tracks, their order and spacing"
      :disabled="songState.tracks.length < 2"
      @click="open = !open"
    >
      <AppIcon name="chevron-down" :size="16" />
    </button>
    <SheetViewPopover v-if="open" :anchor="rootRef" @close="close" />
  </div>
</template>

<script setup lang="ts">
import { defineAsyncComponent, ref } from 'vue'
import { songState } from '../../stores/songState'
import { scoreViewShown, setScoreView } from '../../services/editor/scoreViewCommands'
import AppIcon from '../AppIcon.vue'
// the popover is the lazy sheet-view chunk: the startup toolbar keeps only these buttons
const SheetViewPopover = defineAsyncComponent(() => import('./SheetViewPopover.vue'))

const MODES = [
  { id: 'viewTrackButton', label: 'Track', score: false, tip: 'Track: the edited track alone' },
  { id: 'viewScoreButton', label: 'Score', score: true, tip: 'Score: the tracks stacked (two or more)' },
]

const open = ref(false)
const rootRef = ref<HTMLElement | null>(null)

function close(refocus: boolean): void {
  open.value = false
  if (refocus) document.getElementById('sheetViewButton')?.focus()
}
</script>

<style scoped>
.view-switcher {
  display: flex;
  flex: none;
  align-items: center;
  gap: 2px;
}

.toolbar .view-switcher__modes .tb-button.view-switcher__mode {
  width: auto;
  padding: 0 9px;
  font-size: var(--text-sm);
}

.toolbar .view-switcher__modes .tb-button.view-switcher__mode:disabled {
  opacity: 0.5;
}

.toolbar .tb-button.view-switcher__more {
  width: 22px;
}

</style>
