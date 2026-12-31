<template>
  <p class="phone-speed" aria-live="polite"><strong>{{ speed }}%</strong><span>{{ Math.round((currentTempo * speed) / 100) }} BPM</span></p>
  <input id="phoneSpeedSlider" class="phone-slider" type="range" min="25" max="150" step="1" aria-label="Speed" :value="speed" :aria-valuetext="`${speed}%`" :style="{ '--fill': `${((speed - 25) / 125) * 100}%` }" @input="setPlaybackRate(Number(($event.target as HTMLInputElement).value) / 100)" />
  <div class="phone-presets" role="group" aria-label="Speeds">
    <button v-for="preset in PRESETS" :key="preset" type="button" class="phone-key" :class="{ 'is-current': preset === speed }" :aria-pressed="preset === speed" :data-speed="preset" @click="setPlaybackRate(preset / 100)">{{ preset }}%</button>
  </div>
  <button type="button" class="phone-line" role="switch" :aria-checked="practiceState.trainer" @click="practiceState.trainer = !practiceState.trainer">
    <span class="phone-line__label">Speed trainer<small>{{ trainerText }}</small></span>
    <span class="phone-switch" :class="{ 'is-on': practiceState.trainer }" aria-hidden="true" />
  </button>
  <button type="button" class="phone-line" role="switch" :aria-checked="practiceState.metronome" @click="practiceState.metronome = !practiceState.metronome">
    <span class="phone-line__label">Metronome</span>
    <span class="phone-switch" :class="{ 'is-on': practiceState.metronome }" aria-hidden="true" />
  </button>
  <button id="compactPracticeOptions" type="button" class="phone-line" @click="openOptions">
    <span class="phone-line__label">All practice options<small>Trainer steps and goal, fretboard or keyboard</small></span>
  </button>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { DIALOGS, openDialog } from '../../services/dialogs/dialogs'
import { closePhoneSheet } from '../../stores/phoneShellState'
import { practiceState, setPlaybackRate } from '../../stores/practiceState'
import { useTempoState } from '../../stores/tempoState'

const PRESETS = [50, 60, 75, 90, 100]
const percent = (rate: number) => `${Math.round(rate * 100)}%`

const { currentTempo } = useTempoState()
const speed = computed(() => Math.round(practiceState.playbackRate * 100))
const trainerText = computed(
  () => `+${percent(practiceState.trainerStep)} after every loop, up to ${percent(practiceState.trainerTarget)}`,
)

function openOptions(): void {
  closePhoneSheet()
  void openDialog(DIALOGS.PRACTICE)
}
</script>
