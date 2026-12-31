<template>
  <button v-for="section in sections" :key="section.startBlock" type="button" class="phone-line" role="switch" :aria-checked="isLooped(section)" :data-section="section.startBlock" @click="toggleSection(section.startBlock)">
    <i class="phone-line__colour" :style="{ background: colour(section) }" />
    <span class="phone-line__label">{{ section.text || 'Section' }}<small>{{ barsOf(section) }}</small></span>
    <span class="phone-switch" :class="{ 'is-on': isLooped(section) }" aria-hidden="true" />
  </button>
  <div class="phone-line">
    <span class="phone-line__label">From bar</span>
    <PhoneStepper label="From bar" :value="String(from + 1)" @step="(by) => setLoop(clamp(from + by, 0, to), to)" />
  </div>
  <div class="phone-line">
    <span class="phone-line__label">To bar</span>
    <PhoneStepper label="To bar" :value="String(to + 1)" @step="(by) => setLoop(from, clamp(to + by, from, last))" />
  </div>
  <button v-if="playbackLoopState.active" id="phoneLoopOff" type="button" class="phone-wide-button" @click="clearRange()">Loop off</button>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import PhoneStepper from './PhoneStepper.vue'
import { clearRange } from '../../services/editor/rangeSelection'
import { toggleSection } from '../../services/phoneTransport'
import { isSectionLooped, loopBars } from '../../services/sectionLoops'
import { playbackLoopState } from '../../stores/playbackLoopState'
import { songState } from '../../stores/songState'
import { markerSections, type MarkerSection } from '../../utils/markerSections'

const sections = computed(() => markerSections(songState.measureMeta))
const last = computed(() => Math.max(0, songState.measureMeta.length - 1))
/** The looped bars, or the whole song to start from. */
const from = computed(() => (playbackLoopState.active ? playbackLoopState.startBlock : 0))
const to = computed(() => (playbackLoopState.active ? playbackLoopState.endBlock : last.value))

const isLooped = (section: MarkerSection) => isSectionLooped(section.startBlock, section.endBlock)
const barsOf = ({ startBlock, endBlock }: MarkerSection) =>
  endBlock - startBlock > 1 ? `Bars ${startBlock + 1}–${endBlock}` : `Bar ${endBlock}`
const clamp = (bar: number, least: number, most: number) => Math.min(most, Math.max(least, bar))

function setLoop(first: number, end: number): void {
  if (first !== from.value || end !== to.value || !playbackLoopState.active) loopBars(first, end)
}

function colour(section: MarkerSection): string | undefined {
  const value = songState.measureMeta[section.startBlock]?.marker?.color
  return value ? `rgb(${value.red}, ${value.green}, ${value.blue})` : undefined
}
</script>
