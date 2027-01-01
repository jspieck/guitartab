<template>
  <!-- A picture of the bar: cymbals, snare and toms, kick. The text next to it says what it is. -->
  <svg class="groove-bar" :viewBox="`0 0 ${bar.length} 12`" preserveAspectRatio="none" aria-hidden="true">
    <rect v-for="at in beats" :key="`b${at}`" :x="at" y="0" width="0.08" height="12" class="groove-bar__beat" />
    <rect v-for="hit in hits" :key="`${hit.lane}-${hit.step}`" :x="hit.step + 0.16" :y="hit.lane * 4 + 2 - hit.height / 2"
      width="0.7" :height="hit.height" :class="['groove-bar__hit', `groove-bar__hit--${LANES[hit.lane]}`]" />
  </svg>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { beatSteps, type DrumBar } from '../../data/grooves/bars'
import type { MeterName } from '../../data/grooves/format'
import type { HitStrength } from '../../utils/drumGrid'

const props = defineProps<{ bar: DrumBar; meter: MeterName }>()

const LANES = ['cymbal', 'drum', 'kick'] as const
const HEIGHTS: Record<HitStrength, number> = { ghost: 1, normal: 2.3, accent: 3.5 }
const laneOf = (drum: number) => (drum <= 36 ? 2 : [37, 38, 39, 40, 41, 43, 45, 47, 48, 50].includes(drum) ? 1 : 0)

/** The loudest hit of each lane and step. */
const hits = computed(() =>
  props.bar.flatMap((drums, step) => {
    const lanes = new Map<number, number>()
    for (const [drum, strength] of drums) {
      const lane = laneOf(drum)
      lanes.set(lane, Math.max(lanes.get(lane) ?? 0, HEIGHTS[strength]))
    }
    return [...lanes].map(([lane, height]) => ({ step, lane, height }))
  }),
)
const beats = computed(() => {
  const steps = beatSteps(props.meter, props.bar.length)
  return Array.from({ length: Math.ceil(props.bar.length / steps) }, (_, i) => i * steps)
})
</script>

<style scoped>
.groove-bar {
  display: block;
  width: 100%;
  height: 100%;
}
.groove-bar__beat {
  fill: var(--color-border-strong);
}
.groove-bar__hit--cymbal {
  fill: var(--color-text-faint);
}
.groove-bar__hit--drum {
  fill: var(--color-accent);
}
.groove-bar__hit--kick {
  fill: var(--color-text);
}
</style>
