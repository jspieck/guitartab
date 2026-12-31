<template>
  <h3>Open</h3>
  <PhoneEntryTiles section="open" />
  <h3>Save and share</h3>
  <PhoneEntryTiles section="share" />

  <h3>Song</h3>
  <PhoneEntryLine :entry="entries('song')[0]" />
  <div class="phone-line">
    <AppIcon name="note-quarter" :size="22" />
    <span class="phone-line__label">Tempo</span>
    <PhoneStepper value-id="compactTempo" label="Song tempo" :value="String(currentTempo)" @step="(by) => setSongTempo(Song.bpm + by * 5)" />
  </div>
  <PhoneEntryLine v-for="entry in entries('song').slice(1)" :key="entry.id" :entry="entry" />

  <h3>View</h3>
  <PhoneEntryLine :entry="entries('view')[0]" />
  <div class="phone-line">
    <AppIcon name="zoom-in" :size="22" />
    <span class="phone-line__label">Tab size</span>
    <PhoneStepper label="Tab size" less-id="compactZoomOut" more-id="compactZoomIn" :value="`${Math.round(tabViewportState.zoom * 100)}%`" @step="zoomBy" />
  </div>
  <PhoneEntryLine v-for="entry in entries('view').slice(1)" :key="entry.id" :entry="entry" />

  <h3>Help</h3>
  <PhoneEntryLine v-for="entry in entries('help')" :key="entry.id" :entry="entry" />
</template>

<script setup lang="ts">
import AppIcon from '../AppIcon.vue'
import PhoneEntryLine from './PhoneEntryLine.vue'
import PhoneEntryTiles from './PhoneEntryTiles.vue'
import PhoneStepper from './PhoneStepper.vue'
import Song from '../../stores/song'
import { tabViewportState } from '../../stores/tabViewportState'
import { useTempoState } from '../../stores/tempoState'
import { readCompactZoom, setCompactZoom } from '../../services/compactLayout'
import { setSongTempo } from '../../services/editor/songSettingsCommands'
import { PHONE_MENU_ENTRIES } from '../../services/phoneMenu'

const { currentTempo } = useTempoState()
const entries = (section: keyof typeof PHONE_MENU_ENTRIES) => PHONE_MENU_ENTRIES[section]

function zoomBy(step: -1 | 1): void {
  const container = document.getElementById('mainContent')
  if (container) setCompactZoom(container, readCompactZoom() + step * 0.1)
}
</script>
