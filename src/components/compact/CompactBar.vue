<template>
  <!-- The phone's one slim row: which song and track, undo while editing, the song sheet. -->
  <header id="compactBar" class="phone-top phone-ui">
    <button id="compactTracks" type="button" class="phone-top__track" aria-haspopup="dialog" @click="openPhoneSheet('tracks')">
      <span class="phone-picture"><img :src="picture" alt="" /></span>
      <span class="phone-top__text">
        <span class="phone-top__title">{{ title }}</span>
        <span class="phone-top__name"><span>{{ trackName }}</span><AppIcon name="chevron-down" :size="14" /></span>
        <span class="visually-hidden">All tracks</span>
      </span>
    </button>
    <template v-if="layoutModeState.editing">
      <button type="button" class="phone-icon-button" aria-label="Undo" :disabled="!canUndo" @click="undo()"><AppIcon name="undo" :size="24" /></button>
      <button type="button" class="phone-icon-button" aria-label="Redo" :disabled="!canRedo" @click="redo()"><AppIcon name="redo" :size="24" /></button>
    </template>
    <button id="compactMoreButton" type="button" class="phone-icon-button" aria-label="Song menu" aria-haspopup="dialog" @click="openPhoneSheet('song')">
      <AppIcon name="more" :size="24" />
    </button>
  </header>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import '../../assets/css/phone.css'
import AppIcon from '../AppIcon.vue'
import { useUndoRedo } from '../../composables/useUndoRedo'
import { instrumentIconSrc } from '../../data/instrumentData'
import { layoutModeState } from '../../stores/layoutModeState'
import { openPhoneSheet } from '../../stores/phoneShellState'
import { songState } from '../../stores/songState'

const { canUndo, canRedo, undo, redo } = useUndoRedo()

const title = computed(() => songState.songDescription?.title || 'Untitled')
const trackId = computed(() => songState.currentTrackId ?? 0)
const trackName = computed(() => songState.tracks[trackId.value]?.name || `Track ${trackId.value + 1}`)
const picture = computed(() => instrumentIconSrc(songState.playBackInstrument?.[trackId.value]?.instrument))
</script>
