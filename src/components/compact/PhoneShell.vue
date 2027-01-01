<template>
  <!-- Everything under the tab on a phone; beside it when the phone is held sideways (phone.css). -->
  <div class="phone-player phone-ui">
    <PhoneTransport v-if="layoutModeState.reading && !phoneShellState.landscape" mini />
    <SongNeck v-if="!layoutModeState.editing" />
  </div>
  <SelectionBar v-if="layoutModeState.editing" />
  <section v-if="hasDeck" class="phone-deck phone-ui" aria-label="Tools">
    <PhoneTransport v-if="!layoutModeState.editing && !phoneShellState.landscape && !layoutModeState.reading" />
    <PracticeDeck v-if="layoutModeState.mode === 'practice'" />
    <TouchNotePad v-if="layoutModeState.editing" />
  </section>
  <div class="phone-modes phone-ui">
    <nav class="phone-modes__list" aria-label="Mode">
      <button
        v-for="mode in MODES"
        :id="`phoneMode-${mode.id}`"
        :key="mode.id"
        type="button"
        class="phone-modes__mode"
        :aria-current="layoutModeState.mode === mode.id ? 'true' : undefined"
        @click="chooseMode(mode.id)"
      >
        <AppIcon :name="mode.icon" :size="22" />
        {{ mode.label }}
      </button>
    </nav>
    <PhoneTransport v-if="phoneShellState.landscape" rail />
  </div>
  <PhoneSheets v-if="sheetsLoaded" />
</template>

<script setup lang="ts">
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import AppIcon from '../AppIcon.vue'
import PhoneTransport from './PhoneTransport.vue'
import SongNeck from './SongNeck.vue'
import type { IconName } from '../../assets/icons/icons'
import { layoutModeState, setPhoneMode, type PhoneMode } from '../../stores/layoutModeState'
import { closePhoneSheet, phoneShellState, watchPhoneScreen } from '../../stores/phoneShellState'
import { playbackTransportState } from '../../stores/playbackTransportState'
import Settings from '../../stores/settingsState'
import playback from '../../services/playback'

// Not on the first screen: fetched a moment after it (below), or by the first tap.
const loadTools = () => import('./phoneTools')
const SelectionBar = defineAsyncComponent(() => loadTools().then((tools) => tools.SelectionBar))
const loadPlaying = () => import('../../services/phonePlaying')
const TouchNotePad = defineAsyncComponent(() => loadTools().then((tools) => tools.TouchNotePad))
const PracticeDeck = defineAsyncComponent(() => loadTools().then((tools) => tools.PracticeDeck))
const PhoneSheets = defineAsyncComponent(() => import('./PhoneSheets.vue'))

const MODES: { id: PhoneMode; label: string; icon: IconName }[] = [
  { id: 'play', label: 'Play', icon: 'play' },
  { id: 'edit', label: 'Edit', icon: 'edit' },
  { id: 'practice', label: 'Practice', icon: 'metronome' },
]

const hasDeck = computed(() => layoutModeState.mode !== 'play' || !phoneShellState.landscape)

/** The sheets load with the first one opened and stay mounted, so they can slide out. */
const sheetsLoaded = ref(false)
watch(
  () => phoneShellState.sheet,
  (sheet) => {
    if (sheet != null) sheetsLoaded.value = true
  },
)

function chooseMode(mode: PhoneMode): void {
  // Pausing puts the cursor on the beat that played: that is what one wants to edit. (Held
  // sideways, Play stays in the rail, so the song can run while editing.)
  if (mode === 'edit' && Settings.songPlaying && !phoneShellState.landscape) playback.togglePlayback()
  setPhoneMode(mode)
}

const stopWatching = watchPhoneScreen()
let stopPlaying: (() => void) | null = null
let mounted = true
/** Hiding bars, screen on, lock screen: with the tools, or with the first Play. */
async function startPlaying(): Promise<void> {
  const { startPhonePlaying } = await loadPlaying()
  if (mounted) stopPlaying ??= startPhonePlaying()
}
let stopEditing: (() => void) | null = null
let stopRecent: (() => void) | null = null
/** Selecting with a finger, tapped notes sound, the recent songs: with the tools. */
async function startEditing(): Promise<void> {
  const { startPhoneEditing, startRecentSongs } = await loadTools()
  if (!mounted) return
  stopEditing ??= startPhoneEditing()
  stopRecent ??= startRecentSongs()
}
watch(
  () => layoutModeState.editing,
  (editing) => editing && void startEditing().catch(() => {}),
)
watch(
  () => playbackTransportState.isPlaying,
  (playing) => playing && void startPlaying().catch(() => {}),
)
let preload: ReturnType<typeof setTimeout> | undefined
onMounted(() => {
  closePhoneSheet()
  preload = setTimeout(() => void Promise.all([startEditing(), startPlaying()]).catch(() => {}), 2000)
})
onBeforeUnmount(() => {
  mounted = false
  stopPlaying?.()
  stopEditing?.()
  stopRecent?.()
  clearTimeout(preload)
  stopWatching()
  closePhoneSheet()
})
</script>
