<template>
  <BaseModal :modal-id="DIALOGS.LISTEN.id">
    <template #title>Play along</template>
    <div class="modal-stack listen">
      <fieldset class="listen__choice">
        <legend>Listen to</legend>
        <label><input v-model="settings.input" type="radio" name="listenInput" value="microphone" :disabled="busy" /> Microphone</label>
        <label><input v-model="settings.input" type="radio" name="listenInput" value="midi" :disabled="busy" /> MIDI guitar or keyboard</label>
      </fieldset>
      <fieldset class="listen__choice">
        <legend>Mode</legend>
        <label><input v-model="settings.mode" type="radio" name="listenMode" value="play" :disabled="busy" /> Play along, scored</label>
        <label><input v-model="settings.mode" type="radio" name="listenMode" value="wait" :disabled="busy" /> Wait for me</label>
      </fieldset>

      <div v-if="settings.input === 'microphone'" class="listen__input">
        <div class="listen__row">
          <span>Level</span>
          <div class="listen__meter" role="meter" aria-label="Input level" aria-valuemin="0" aria-valuemax="100" :aria-valuenow="levelPercent">
            <div class="listen__meter-fill" :style="{ width: `${levelPercent}%` }"></div>
          </div>
        </div>
        <div class="listen__row">
          <span id="listenLatency">Latency {{ latencyText }}</span>
          <button id="listenLatencyTest" type="button" class="modal-secondary-button" :disabled="state.calibrating || state.starting" @click="testLatency">
            {{ state.calibrating ? 'Listening…' : 'Test latency' }}
          </button>
        </div>
        <p v-if="state.calibrationMessage" class="listen__note" role="status">{{ state.calibrationMessage }}</p>
      </div>
      <div v-else class="listen__input">
        <p v-if="!midiState.supported" class="listen__note">This browser has no MIDI.</p>
        <p v-else-if="midiState.error" class="listen__note">{{ midiState.error }}</p>
        <p v-else-if="midiState.devices.length === 0" class="listen__note">No MIDI device found. Connect one and open this window again.</p>
        <label v-for="device in midiState.devices" :key="device.id" class="listen__check">
          <input type="checkbox" :checked="device.connected" @change="toggleMidiDevice(device.id)" />
          {{ device.name }}
        </label>
      </div>

      <div v-if="settings.mode === 'play'" class="listen__options">
        <label class="listen__check">
          <input id="listenMuteOwn" v-model="settings.muteOwnPart" type="checkbox" />
          Leave my part out of playback
        </label>
        <label class="listen__check">
          <input id="listenTrainer" v-model="settings.trainer" type="checkbox" />
          Speed trainer: faster after a pass of at least
          <select id="listenTarget" v-model.number="settings.targetAccuracy" aria-label="Target score" @click.stop>
            <option v-for="target in TARGETS" :key="target" :value="target">{{ percent(target) }}</option>
          </select>
        </label>
      </div>

      <p class="listen__note">
        {{ partText }}.
        <template v-if="settings.input === 'microphone'">Headphones keep the backing out of the microphone.</template>
        <template v-if="settings.mode === 'wait'"> The cursor waits on each beat until you play it.</template>
      </p>

      <div class="listen__actions">
        <button id="listenStart" type="button" class="modal-primary-button" :disabled="state.starting || state.calibrating" @click="toggle">
          {{ busy ? 'Stop' : settings.mode === 'play' ? 'Start and play' : 'Start' }}
        </button>
        <button v-if="state.passes.length > 0 || hasMarks" id="listenClear" type="button" class="modal-secondary-button" :disabled="busy" @click="clearResults">Clear</button>
      </div>
      <p v-if="state.error" class="listen__error" role="alert">{{ state.error }}</p>

      <section v-if="settings.mode === 'play' && (state.active || state.passes.length > 0)" class="listen__results" aria-live="polite">
        <div class="listen__score">
          <span id="listenScore" class="listen__percent">{{ shown ? percent(shown.accuracy) : '–' }}</span>
          <span class="listen__score-label">{{ scoreLabel }}</span>
        </div>
        <ul v-if="shown" class="listen__counts">
          <li class="listen__count listen__count--hit">{{ shown.hit }} hit</li>
          <li class="listen__count listen__count--near">{{ shown.early + shown.late }} early or late</li>
          <li class="listen__count listen__count--miss">{{ shown.wrong }} wrong, {{ shown.missed }} missed</li>
        </ul>
        <p v-if="timingText" class="listen__note">{{ timingText }}</p>
        <p v-if="state.heard" class="listen__note">Heard: {{ state.heard }}</p>
        <table v-if="state.passes.length > 0" class="listen__table">
          <caption>Passes</caption>
          <tbody>
            <tr v-for="result in state.passes.slice(0, 6)" :key="result.pass">
              <th scope="row">Pass {{ result.pass }}</th>
              <td>{{ percent(result.summary.accuracy) }}</td>
              <td>at {{ percent(result.rate) }} speed</td>
            </tr>
          </tbody>
        </table>
        <table v-if="lastSections.length > 1" class="listen__table">
          <caption>Sections, last pass</caption>
          <tbody>
            <tr v-for="section in lastSections" :key="section.text">
              <th scope="row">{{ section.text }}</th>
              <td>{{ percent(section.summary.accuracy) }}</td>
            </tr>
          </tbody>
        </table>
      </section>

      <section v-if="settings.mode === 'wait' && (state.active || state.wait.done > 0)" class="listen__results" aria-live="polite">
        <p v-if="state.wait.target" class="listen__target">Play: <strong id="listenWaitTarget">{{ state.wait.target }}</strong></p>
        <p v-else-if="state.wait.finished" class="listen__target">Done.</p>
        <p id="listenWaitProgress" class="listen__note">
          {{ state.wait.done }} {{ state.wait.done === 1 ? 'beat' : 'beats' }} played, {{ state.wait.firstTry }} right the first time.
        </p>
        <p v-if="state.heard" class="listen__note">Heard: {{ state.heard }}</p>
      </section>
    </div>
  </BaseModal>
</template>

<script setup lang="ts">
import { computed, onUnmounted, watch } from 'vue'
import BaseModal from './BaseModal.vue'
import { DIALOGS } from '../services/dialogs/dialogs'
import { useDialogOpen } from '../composables/useDialogOpen'
import { listeningMarks } from '../stores/listeningMarksState'
import { listeningState as state } from '../stores/listeningState'
import { songState } from '../stores/songState'
import { midiState, refreshMidiDevices, toggleMidiDevice } from '../services/midi/devices'
import {
  clearMarks,
  endListening,
  startListening,
  stopListening,
  testLatency,
} from '../services/listening/listeningSession'

/**
 * Play along (Big win 37): the app listens through the microphone or a MIDI instrument and
 * scores the shown track's part, or waits on each beat until it is played. The microphone is
 * open only while listening runs; closing the window stops it and takes the marks off the tab.
 */
const TARGETS = [0.7, 0.8, 0.85, 0.9, 0.95]

const isOpen = useDialogOpen(DIALOGS.LISTEN.id)
const settings = state.settings

const busy = computed(() => state.active || state.starting)
const levelPercent = computed(() => Math.round(state.level * 100))
const hasMarks = computed(() => Object.keys(listeningMarks.bars).length > 0)

function percent(value: number | null): string {
  return value == null ? '–' : `${Math.round(value * 100)} %`
}

const latencyText = computed(() =>
  settings.latencyMs == null ? 'not measured (estimated)' : `${settings.latencyMs} ms`,
)

const partText = computed(() => {
  const track = songState.tracks[songState.currentTrackId]
  const name = track?.name?.trim() || `Track ${songState.currentTrackId + 1}`
  return `Scores the shown part: ${name}${songState.numVoices > 1 ? `, voice ${songState.currentVoiceId + 1}` : ''}`
})

/** The pass being played, or the last one scored. */
const shown = computed(() => state.current ?? state.passes[0]?.summary ?? null)

const scoreLabel = computed(() => {
  if (state.active && state.current != null) return `pass ${state.pass} so far`
  if (state.passes[0] != null) return `pass ${state.passes[0].pass}`
  return 'waiting for the first beats'
})

const timingText = computed(() => {
  const mean = shown.value?.meanOffsetMs
  if (mean == null || Math.abs(mean) < 15) return ''
  return `On average ${Math.abs(mean)} ms ${mean > 0 ? 'behind' : 'ahead of'} the beat.`
})

const lastSections = computed(() => state.passes[0]?.sections ?? [])

function toggle(): void {
  if (busy.value) stopListening()
  else void startListening()
}

function clearResults(): void {
  state.passes = []
  state.current = null
  state.wait = { target: '', done: 0, firstTry: 0, finished: false }
  clearMarks()
}

watch(
  () => [isOpen.value, settings.input] as const,
  ([open, input]) => {
    if (open && input === 'midi') void refreshMidiDevices()
  },
  { immediate: true },
)
// the microphone only while the window is open
watch(isOpen, (open) => {
  if (!open) endListening()
})
onUnmounted(endListening)
</script>

<style scoped>
.listen {
  width: min(380px, 100%);
}

.listen__choice {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 16px;
  margin: 0;
  padding: 0;
  border: 0;
}

.listen__choice legend {
  width: 100%;
  margin-bottom: 4px;
  padding: 0;
  font-weight: 600;
  font-size: var(--text-sm);
  color: var(--color-text-muted);
}

.listen__choice label,
.listen__check {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.listen__input,
.listen__options {
  display: grid;
  gap: 6px;
}

.listen__row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.listen__meter {
  flex: 1;
  max-width: 220px;
  height: 8px;
  border-radius: 4px;
  background: var(--color-surface-sunken);
  overflow: hidden;
}

.listen__meter-fill {
  height: 100%;
  background: var(--color-success);
  transition: width 80ms linear;
}

.listen__note {
  margin: 0;
  font-size: var(--text-sm);
  color: var(--color-text-muted);
}

.listen__error {
  margin: 0;
  color: var(--color-danger);
}

.listen__actions {
  display: flex;
  gap: 8px;
}

.listen__results {
  display: grid;
  gap: 8px;
  padding-top: 10px;
  border-top: 1px solid var(--color-border);
}

.listen__score {
  display: flex;
  align-items: baseline;
  gap: 10px;
}

.listen__percent {
  font-size: 32px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.listen__score-label {
  color: var(--color-text-muted);
}

.listen__counts {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.listen__count {
  padding: 2px 8px;
  border-radius: 10px;
  border: 1px solid;
  font-size: var(--text-sm);
}

.listen__count--hit {
  border-color: var(--tab-score-hit);
  background: var(--tab-score-hit-fill);
}

.listen__count--near {
  border-color: var(--tab-score-near);
  background: var(--tab-score-near-fill);
}

.listen__count--miss {
  border-color: var(--tab-score-miss);
  background: var(--tab-score-miss-fill);
}

.listen__table {
  width: 100%;
  border-collapse: collapse;
  font-size: var(--text-sm);
}

.listen__table caption {
  text-align: left;
  font-weight: 600;
  color: var(--color-text-muted);
  padding-bottom: 2px;
}

.listen__table th {
  text-align: left;
  font-weight: normal;
}

.listen__table td {
  text-align: right;
  font-variant-numeric: tabular-nums;
}

.listen__target {
  margin: 0;
  font-size: 18px;
}
</style>
