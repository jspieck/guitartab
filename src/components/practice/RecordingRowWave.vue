<template>
  <!-- The recording's waveform on the sequencer's bars. Clicks go to the row (Sequencer.vue). -->
  <svg v-if="session.status === 'ready'" id="recordingRowWave" class="recording-row-wave" :class="{ 'recording-row-wave--off': silent }"
    :width="width" :height="height" aria-hidden="true">
    <path :d="path" />
  </svg>
  <span v-else id="recordingRowMessage" class="recording-row-message">{{ session.message }}</span>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { barLines, songEnd } from '../../services/recording/recordingSession'
import { recordingSession as session } from '../../stores/recordingSessionState'
import type { RecordingLink } from '../../stores/recordingState'
import { barWavePath } from '../../utils/waveform'

const props = defineProps<{ link: RecordingLink; bars: number; barWidth: number; height: number }>()

const silent = computed(() => props.link.muted === true || !props.link.enabled)
const width = computed(() => props.bars * props.barWidth)

const path = computed(() => {
  // The lines aren't reactive themselves: this counts their changes.
  void session.mapVersion
  if (session.peaks == null || session.status !== 'ready') return ''
  const lines = barLines()
  // A repeated bar shows its first time.
  const spans: { from: number; to: number }[] = []
  lines.forEach(({ blockId, seconds }, i) => {
    spans[blockId] ??= { from: seconds, to: lines[i + 1]?.seconds ?? songEnd() }
  })
  return barWavePath(session.peaks, spans.slice(0, props.bars), props.barWidth, props.height)
})
</script>

<style scoped>
.recording-row-wave {
  display: block;
  pointer-events: none;
  fill: var(--color-accent);
}

.recording-row-wave--off {
  fill: var(--color-text-faint);
}

.recording-row-message {
  position: sticky;
  left: 0;
  padding: 0 8px;
  color: var(--color-text-muted);
  font-size: var(--text-sm);
  pointer-events: none;
}
</style>
