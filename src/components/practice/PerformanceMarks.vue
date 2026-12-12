<template>
  <g class="performance-marks" aria-hidden="true">
    <g
      v-for="mark in drawn"
      :key="mark.beatId"
      class="performance-mark"
      :class="[`performance-mark--${mark.verdict}`, { 'performance-mark--stale': mark.stale }]"
      :data-beat="mark.beatId"
      :data-verdict="mark.verdict"
    >
      <title>{{ mark.title }}</title>
      <rect
        v-for="y in mark.ys"
        :key="y"
        :x="mark.x - 10"
        :y="y - 9"
        width="20"
        height="18"
        rx="7"
        class="performance-mark__ring"
      />
      <text v-if="mark.offset" :x="mark.x" :y="-4" text-anchor="middle" class="performance-mark__offset">{{ mark.offset }}</text>
    </g>
  </g>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { listeningMarks } from '../../stores/listeningMarksState'
import { stringLine } from '../../utils/tabStrings'
import type { TabBeat } from '../../types/tab'

/**
 * Listening marks on one bar of the tab (Big win 37): a ring around each note of a played
 * beat, green for a hit, amber early or late (with the offset in ms above the strings), red
 * wrong or missed, blue for the beat wait mode waits for. Last pass's marks are faint.
 * Mounted by TabMeasure only while listening marks are shown; doesn't take clicks.
 */
const props = defineProps<{
  bar: string
  beats: TabBeat[]
  /** x of a beat's notes in the bar */
  noteX: (beatId: number) => number
  stringSpacing: number
  numStrings: number
}>()

const TITLES: Record<string, string> = {
  hit: 'Hit',
  early: 'Early',
  late: 'Late',
  wrong: 'Wrong notes',
  missed: 'Missed',
  waiting: 'Play this',
  retried: 'Right after another try',
}

const drawn = computed(() => {
  const marks = listeningMarks.bars[props.bar]
  if (marks == null) return []
  return Object.entries(marks).flatMap(([key, mark]) => {
    const beatId = Number(key)
    const beat = props.beats[beatId]
    if (beat == null) return []
    const strings = (beat.notes ?? []).flatMap((note, string) => (note != null && !note.tied ? [string] : []))
    // notes without a string (a keyboard part): one ring in the middle
    const ys = strings.length > 0
      ? strings.map((string) => stringLine(string, props.numStrings) * props.stringSpacing)
      : [((props.numStrings - 1) * props.stringSpacing) / 2]
    const timed = mark.verdict === 'early' || mark.verdict === 'late'
    const offset = timed && mark.offsetMs != null ? `${mark.offsetMs > 0 ? '+' : '−'}${Math.abs(mark.offsetMs)}` : ''
    const title = `${TITLES[mark.verdict]}${mark.offsetMs != null && timed ? ` (${offset} ms)` : ''}`
    return [{ beatId, verdict: mark.verdict, stale: mark.stale === true, x: props.noteX(beatId), ys, offset, title }]
  })
})
</script>

<style scoped>
.performance-marks {
  pointer-events: none;
}

.performance-mark__ring {
  fill: none;
  stroke-width: 2;
}

.performance-mark--hit .performance-mark__ring {
  stroke: var(--tab-score-hit);
  fill: var(--tab-score-hit-fill);
}

.performance-mark--early .performance-mark__ring,
.performance-mark--late .performance-mark__ring,
.performance-mark--retried .performance-mark__ring {
  stroke: var(--tab-score-near);
  fill: var(--tab-score-near-fill);
}

.performance-mark--wrong .performance-mark__ring,
.performance-mark--missed .performance-mark__ring {
  stroke: var(--tab-score-miss);
  fill: var(--tab-score-miss-fill);
}

.performance-mark--missed .performance-mark__ring {
  stroke-dasharray: 3 2;
}

.performance-mark--waiting .performance-mark__ring {
  stroke: var(--color-accent);
  stroke-width: 2.5;
  animation: performance-mark-pulse 1s ease-in-out infinite alternate;
}

.performance-mark__offset {
  font-size: 10px;
  font-weight: 600;
  fill: var(--tab-score-near);
}

.performance-mark--stale {
  opacity: 0.35;
}

@keyframes performance-mark-pulse {
  from {
    stroke-opacity: 1;
  }
  to {
    stroke-opacity: 0.35;
  }
}

@media (prefers-reduced-motion: reduce) {
  .performance-mark--waiting .performance-mark__ring {
    animation: none;
  }
}

@media print {
  .performance-marks {
    display: none;
  }
}
</style>
