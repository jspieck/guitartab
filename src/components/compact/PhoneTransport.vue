<template>
  <section class="phone-transport" :class="{ 'phone-transport--rail': rail, 'phone-transport--mini': mini }" aria-label="Playback">
    <button
      id="compactLoop"
      type="button"
      class="phone-icon-button"
      :class="{ 'is-on': playbackLoopState.active }"
      aria-haspopup="dialog"
      :aria-label="playbackLoopState.active ? `Loop: ${loopName}` : 'Loop'"
      v-if="!mini && (!rail || !layoutModeState.editing)"
      @click="openPhoneSheet('loop')"
    ><AppIcon name="loop" :size="24" /></button>
    <button v-if="!rail && !mini" id="compactBarBack" type="button" class="phone-icon-button" aria-label="Previous bar" @click="stepBar(-1)">
      <AppIcon name="bar-back" :size="24" />
    </button>
    <!-- Speed before Play in the rail: Play sits at the bottom, under the thumb. -->
    <button v-if="rail && !layoutModeState.editing" id="compactSpeed" type="button" class="phone-value-button" :class="{ 'is-on': speed !== 100 }" aria-haspopup="dialog" :aria-label="`Speed: ${speed}%`" @click="openPhoneSheet('speed')">{{ speed }}%</button>
    <button
      id="compactPlay"
      type="button"
      class="phone-pick"
      :class="{ 'is-loading': loading != null, 'is-waiting': soundFontState.playWhenReady }"
      :style="loading != null ? { '--load-progress': soundFontProgress() ?? 0 } : undefined"
      :aria-label="playbackTransportState.isPlaying ? 'Pause' : loading ?? 'Play'"
      :aria-pressed="soundFontState.playWhenReady || undefined"
      @pointerenter="playback.preloadStart()"
      @click="playback.togglePlayback()"
    >
      <svg class="phone-pick__shape" viewBox="0 0 68 60" aria-hidden="true">
        <path :d="PICK" />
      </svg>
      <AppIcon :name="playbackTransportState.isPlaying ? 'pause' : 'play'" :size="28" />
    </button>
    <template v-if="!rail && !mini">
      <button id="compactBarForward" type="button" class="phone-icon-button" aria-label="Next bar" @click="stepBar(1)">
        <AppIcon name="bar-forward" :size="24" />
      </button>
      <button id="compactSpeed" type="button" class="phone-value-button" :class="{ 'is-on': speed !== 100 }" aria-haspopup="dialog" :aria-label="`Speed: ${speed}%`" @click="openPhoneSheet('speed')">{{ speed }}%</button>
    </template>
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import AppIcon from '../AppIcon.vue'
import { layoutModeState } from '../../stores/layoutModeState'
import { openPhoneSheet } from '../../stores/phoneShellState'
import { playbackLoopState } from '../../stores/playbackLoopState'
import { playbackTransportState } from '../../stores/playbackTransportState'
import { practiceState } from '../../stores/practiceState'
import { soundFontLoadingLabel, soundFontProgress, soundFontState } from '../../stores/soundFontState'
import playback from '../../services/playback'
import { stepBar } from '../../services/phoneTransport'
import { loopedSection } from '../../services/sectionLoops'

defineProps<{
  /** In the rail at the side of a phone held sideways: no bar buttons. */
  rail?: boolean
  /** While the song plays: only the pick, beside the neck. */
  mini?: boolean
}>()

/** A guitar pick lying on its side, pointing at what comes next. */
const PICK = 'M10 5C24-1 48 11 61 24q6 6 0 12C48 49 24 61 10 55 2 50 2 10 10 5Z'

const loading = computed(() => soundFontLoadingLabel())
const speed = computed(() => Math.round(practiceState.playbackRate * 100))
const loopName = computed(
  () => loopedSection()?.text || `bars ${playbackLoopState.startBlock + 1} to ${playbackLoopState.endBlock + 1}`,
)
</script>
