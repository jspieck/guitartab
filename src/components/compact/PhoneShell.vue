<template>
  <!-- Everything under the tab on a phone; beside it when the phone is held sideways (phone.css). -->
  <SongNeck v-if="!layoutModeState.editing" />
  <section v-if="hasDeck" class="phone-deck phone-ui" aria-label="Tools">
    <PhoneTransport v-if="!layoutModeState.editing && !phoneShellState.landscape" />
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
import Settings from '../../stores/settingsState'
import playback from '../../services/playback'

// Not on the first screen: fetched a moment after it (below), or by the first tap.
const loadTools = () => Promise.all([import('./TouchNotePad.vue'), import('./PracticeDeck.vue')])
const TouchNotePad = defineAsyncComponent(() => loadTools().then(([pad]) => pad.default))
const PracticeDeck = defineAsyncComponent(() => loadTools().then(([, deck]) => deck.default))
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
let preload: ReturnType<typeof setTimeout> | undefined
onMounted(() => {
  closePhoneSheet()
  preload = setTimeout(() => void loadTools().catch(() => {}), 2000)
})
onBeforeUnmount(() => {
  clearTimeout(preload)
  stopWatching()
  closePhoneSheet()
})
</script>
