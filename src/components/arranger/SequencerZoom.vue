<template>
  <Teleport to=".seqHeader">
    <button id="sequencerZoomOut" type="button" class="seqHeaderBtn seq-zoom" :disabled="!canZoom(-1)" aria-label="Narrower bars" v-hint="'Narrower bars · Ctrl+mouse wheel; the whole song: Arrange menu'" @click="zoomSequencer(-1)"><AppIcon name="zoom-out" /></button>
    <button id="sequencerZoomIn" type="button" class="seqHeaderBtn seq-zoom" :disabled="!canZoom(1)" aria-label="Wider bars" v-hint="'Wider bars, with their notes · Ctrl+mouse wheel'" @click="zoomSequencer(1)"><AppIcon name="zoom-in" /></button>
  </Teleport>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, watch } from 'vue'
import AppIcon from '../AppIcon.vue'
import { vHint } from '../../composables/vHint'
import { sequencerState } from '../../stores/sequencerState'
import { canZoom, numberStep, sequencerStrip, zoomSequencer } from './sequencerZoom'

/** The sequencer's zoom: two buttons in its header and Ctrl+wheel over the bars. */
const main = document.getElementById('sequencerMain')!

/** The bars and the free space beside them, where a narrow song ends up. */
const area = sequencerStrip()!

// touchpads send many small steps
let turned = 0
function onWheel(event: WheelEvent): void {
  if (!event.ctrlKey && !event.metaKey) return
  event.preventDefault()
  event.stopPropagation()
  turned += event.deltaMode === 0 ? event.deltaY : event.deltaY * 30
  if (Math.abs(turned) < 40) return
  // quick turns arrive as one event
  for (let steps = Math.max(1, Math.round(Math.abs(turned) / 120)); steps > 0; steps -= 1)
    zoomSequencer(turned > 0 ? -1 : 1, event.clientX)
  turned = 0
}

watch(
  () => numberStep(sequencerState.barWidth),
  (step) => {
    if (step === 1) delete main.dataset.numbers
    else main.dataset.numbers = String(step)
  },
  { immediate: true },
)

onMounted(() => area.addEventListener('wheel', onWheel, { passive: false }))
onBeforeUnmount(() => area.removeEventListener('wheel', onWheel))
</script>

<style>
/* behind the other header buttons, in front of the spacer */
.seqHeader__spacer {
  order: 1;
}

.seq-zoom:disabled {
  opacity: 0.4;
  cursor: default;
}

/* Narrow bars: a number (and a grid line) only every few bars. */
#sequencerMain[data-numbers] .beat.beatNumber {
  overflow: visible;
  /* the next cells must not cover it */
  background: none;
  text-align: left;
  white-space: nowrap;
}

#sequencerMain[data-numbers='2'] .beat:not(:nth-of-type(2n + 1)),
#sequencerMain[data-numbers='5'] .beat:not(:nth-of-type(5n + 1)),
#sequencerMain[data-numbers='10'] .beat:not(:nth-of-type(10n + 1)),
#sequencerMain[data-numbers='20'] .beat:not(:nth-of-type(20n + 1)),
#sequencerMain[data-numbers='50'] .beat:not(:nth-of-type(50n + 1)) {
  border-left-width: 0;
  font-size: 0;
}
</style>
