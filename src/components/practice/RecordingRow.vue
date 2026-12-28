<template>
  <!-- The linked recording among the sequencer's rows (columns: Sequencer.vue, sequencer.scss). -->
  <div id="recordingRow" class="seqRow recording-row disable-select" :class="{ 'recording-row--off': silent }">
    <span class="seqRow__stripe recording-row__stripe"></span>
    <span class="seqRow__iconBtn seqRow__masterIcon"><AppIcon name="audio-export" :size="18" /></span>
    <button id="recordingRowName" type="button" class="seqRow__name" v-hint="`${link.name}: line up its bars, replace or remove it`" @click="openSettings">Recording</button>
    <div class="seqRow__ms">
      <button id="recordingMute" type="button" class="muteBtn" aria-label="Mute the recording" :aria-pressed="silent"
        v-hint="silent ? 'Hear the recording again' : 'Mute the recording (the song keeps its timing)'" @click="setMuted(!silent)">
        <span :class="['muteBtnCircle', { muted: silent }]">M</span>
      </button>
      <button id="recordingSolo" type="button" class="soloBtn" aria-label="Solo the recording" :aria-pressed="!!link.solo"
        v-hint="'Solo the recording: play it without the tracks'" @click="toggleSolo">
        <span :class="['muteBtnCircle', { muted: link.solo }]">S</span>
      </button>
    </div>
    <div class="volumeFader" v-hint="`Recording volume: ${Math.round(link.volume * 100)}%`">
      <div class="volume">
        <input id="recordingRowVolume" :value="link.volume" type="range" min="0" max="1" step="0.01" aria-label="Recording volume"
          @input="setVolume(Number(($event.target as HTMLInputElement).value))" />
      </div>
    </div>
    <template v-if="showEffects"><span></span><span></span></template>
    <button id="recordingRowSettings" type="button" class="seqRow__menu seq-icon-button" aria-label="Recording settings"
      v-hint="'Line up the bars, replace or remove the recording'" @click="openSettings"><AppIcon name="settings" /></button>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import AppIcon from '../AppIcon.vue'
import { vHint } from '../../composables/vHint'
import { DIALOGS, openDialog } from '../../services/dialogs/dialogs'
import { setMuted, setVolume, startRecordingSession, toggleSolo } from '../../services/recording/recordingSession'
import type { RecordingLink } from '../../stores/recordingState'

const props = defineProps<{ link: RecordingLink; showEffects: boolean }>()

startRecordingSession()

/** Muted here, or not playing with the song at all (switched off in its dialog). */
const silent = computed(() => props.link.muted === true || !props.link.enabled)

function openSettings(): void {
  void openDialog(DIALOGS.RECORDING)
}
</script>

<style scoped>
.recording-row {
  cursor: default;
}

.recording-row__stripe {
  background: var(--color-accent);
}
</style>
