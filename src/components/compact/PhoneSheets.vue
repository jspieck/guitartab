<template>
  <PhoneSheet :sheet-id="SHEETS[shown].id" :title="title" :subtitle="subtitle" :full="SHEETS[shown].full" :open="phoneShellState.sheet != null" @close="closePhoneSheet">
    <component :is="SHEETS[shown].body" />
  </PhoneSheet>
</template>

<script setup lang="ts">
import { computed, ref, watch, type Component } from 'vue'
import PhoneSheet from './PhoneSheet.vue'
import LoopSheet from './LoopSheet.vue'
import SaveSheet from './SaveSheet.vue'
import SongSheet from './SongSheet.vue'
import SpeedSheet from './SpeedSheet.vue'
import TracksSheet from './TracksSheet.vue'
import { closePhoneSheet, phoneShellState, type PhoneSheetId } from '../../stores/phoneShellState'
import { songState } from '../../stores/songState'
import { useTempoState } from '../../stores/tempoState'
import { keyName } from '../../utils/keySignature'

const SHEETS: Record<PhoneSheetId, { id: string; title: string; full?: boolean; body: Component }> = {
  tracks: { id: 'phoneTracksSheet', title: 'Tracks', body: TracksSheet },
  song: { id: 'compactMoreMenu', title: '', full: true, body: SongSheet },
  save: { id: 'phoneSaveSheet', title: 'Save as', full: true, body: SaveSheet },
  loop: { id: 'phoneLoopSheet', title: 'Loop', body: LoopSheet },
  speed: { id: 'phoneSpeedSheet', title: 'Speed', body: SpeedSheet },
}

/** The sheet on screen; the last one while it slides out. */
const shown = ref<PhoneSheetId>(phoneShellState.sheet ?? 'song')
watch(
  () => phoneShellState.sheet,
  (sheet) => {
    if (sheet != null) shown.value = sheet
  },
)

const { currentTempo } = useTempoState()
const title = computed(() =>
  shown.value === 'song' ? songState.songDescription?.title || 'Untitled' : SHEETS[shown.value].title,
)
const subtitle = computed(() => {
  if (shown.value !== 'song') return undefined
  const bars = songState.measureMeta.length
  return [
    songState.songDescription?.author,
    songState.measureMeta[0] ? keyName(songState.measureMeta[0]) : null,
    `${currentTempo.value} BPM`,
    `${bars} ${bars === 1 ? 'bar' : 'bars'}`,
  ]
    .filter(Boolean)
    .join(' · ')
})
</script>
