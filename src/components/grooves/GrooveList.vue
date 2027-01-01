<template>
  <!-- Radio buttons: one Tab stop, arrow keys go through the grooves (and through what plays). -->
  <div class="groove-list" role="radiogroup" :aria-label="label">
    <label v-for="row in rows" :key="row.offer.id" class="groove-list__row"
      :class="{ 'groove-list__row--on': row.offer.id === modelValue }">
      <input class="visually-hidden" type="radio" :name="name" :value="row.offer.id" :checked="row.offer.id === modelValue"
        @change="emit('update:modelValue', row.offer.id)" />
      <span class="groove-list__text">
        <span class="groove-list__name">{{ row.offer.name }}</span>
        <span class="groove-list__detail">{{ row.offer.detail }}</span>
      </span>
      <span v-if="row.bar" class="groove-list__bar"><GrooveBar :bar="row.bar" :meter="row.meter" /></span>
    </label>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import GrooveBar from './GrooveBar.vue'
import type { MeterName } from '../../data/grooves/format'
import { canPlay, type DrumOffer } from '../../services/grooves/offers'

const props = defineProps<{ offers: readonly DrumOffer[]; modelValue: string; meter: MeterName; label: string; name: string }>()
const emit = defineEmits<{ 'update:modelValue': [id: string] }>()

const rows = computed(() =>
  props.offers.map((offer) => {
    const meter = canPlay(offer, props.meter) ? props.meter : (offer.meters?.[0] ?? props.meter)
    return { offer, meter, bar: offer.source.bar(0, 0, meter) }
  }),
)
</script>

<style scoped>
.groove-list {
  display: flex;
  flex-direction: column;
  min-height: 0;
  overflow-y: auto;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-surface-sunken);
}
.groove-list__row {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 42px;
  margin: 0;
  padding: 4px 10px;
  border-bottom: 1px solid var(--color-divider);
  color: var(--color-text);
  cursor: pointer;
}
.groove-list__row:last-child {
  border-bottom: 0;
}
.groove-list__row:hover {
  background: var(--color-hover);
}
.groove-list__row--on,
.groove-list__row--on:hover {
  background: var(--color-accent-soft);
}
.groove-list__row:focus-within {
  outline: 2px solid var(--color-accent);
  outline-offset: -2px;
}
.groove-list__text {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
}
.groove-list__name {
  overflow: hidden;
  font-size: 13px;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.groove-list__detail {
  color: var(--color-text-muted);
  font-size: 11px;
}
.groove-list__row--on .groove-list__name,
.groove-list__row--on .groove-list__detail {
  color: var(--color-on-accent-soft);
}
.groove-list__bar {
  flex: none;
  width: 92px;
  height: 26px;
}
</style>
