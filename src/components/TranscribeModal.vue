<template>
  <BaseModal :modal-id="DIALOGS.TRANSCRIBE.id">
    <template #title>Song from audio (trial)</template>
    <div class="modal-stack transcribe">
      <input
        id="transcribeFileInput"
        ref="fileInput"
        type="file"
        accept="audio/*,.mp3,.wav,.ogg,.oga,.opus,.flac,.m4a,.aac,.webm"
        class="transcribe__file"
        tabindex="-1"
        aria-hidden="true"
        @change="onFileChosen"
      />

      <ModalSelectField v-if="state.phase === 'empty'" label="Recording of" select-id="transcribeRecording">
        <select id="transcribeRecording" :value="state.recording" @change="onRecording">
          <option value="solo">One guitar or bass alone</option>
          <option value="band">A band: split off the guitar and bass</option>
        </select>
      </ModalSelectField>

      <div v-if="state.recording === 'solo'" class="transcribe__row">
        <ModalSelectField label="Instrument" select-id="transcribeKind">
          <select id="transcribeKind" :value="state.parts[0].kind" @change="onKind">
            <option value="guitar">Guitar</option>
            <option value="bass">Bass</option>
          </select>
        </ModalSelectField>
        <ModalSelectField label="Tuning" select-id="transcribeTuning-0">
          <select id="transcribeTuning-0" :value="state.parts[0].tuning.join()" @change="onTuning(0, $event)">
            <option v-for="preset in tunings(state.parts[0].kind)" :key="preset.label" :value="preset.tuning.join()">{{ preset.label }}</option>
          </select>
        </ModalSelectField>
      </div>

      <template v-if="state.phase === 'empty'">
        <p class="transcribe__note">
          Open an MP3, WAV, Ogg, FLAC or M4A file. You get a first draft of the tab to correct. It works best
          with a clean sound. The recording stays in this browser.
        </p>
        <p v-if="state.recording === 'band'" id="transcribeSplitNote" class="transcribe__note">
          Splitting a band needs a model of about {{ SPLIT_DOWNLOAD_MB }} MB. It is downloaded from Hugging Face the
          first time and kept in this browser. With a graphics card the split takes less time than the song is
          long, without one about twice as long. Two guitars end up in one track.
        </p>
        <button id="transcribeOpen" type="button" class="modal-primary-button" @click="fileInput?.click()">Open a recording…</button>
      </template>

      <template v-else-if="busy">
        <p class="transcribe__note" role="status">{{ busyLabel }}</p>
        <progress id="transcribeProgress" class="transcribe__progress" :value="measured ? state.progress : undefined" max="1" :aria-label="busyLabel"></progress>
        <button v-if="state.phase !== 'creating'" id="transcribeCancel" type="button" class="modal-secondary-button" @click="closeRecording">Cancel</button>
      </template>

      <template v-else>
        <div class="transcribe__row transcribe__row--file">
          <p class="transcribe__name">
            <strong>{{ state.fileName }}</strong>
            <span id="transcribeHeard" class="transcribe__note" role="status">{{ formatDuration(state.duration) }}, {{ state.notes.length }} notes heard</span>
          </p>
          <button type="button" class="modal-secondary-button" @click="closeRecording">Open another…</button>
        </div>

        <section v-if="state.recording === 'band'" class="transcribe__beat" aria-labelledby="transcribePartsHeading">
          <h3 id="transcribePartsHeading" class="transcribe__heading">Parts</h3>
          <div v-for="(part, i) in state.parts" :key="part.kind" class="transcribe__part">
            <label><input :id="`transcribeUse-${i}`" v-model="part.use" type="checkbox" /> {{ PART_NAMES[part.kind] }}, {{ part.notes.length }} notes</label>
            <select :id="`transcribeTuning-${i}`" class="select" :aria-label="`${PART_NAMES[part.kind]} tuning`" :value="part.tuning.join()" @change="onTuning(i, $event)">
              <option v-for="preset in tunings(part.kind)" :key="preset.label" :value="preset.tuning.join()">{{ preset.label }}</option>
            </select>
            <button :id="`transcribePlay-${i}`" type="button" class="modal-secondary-button" :aria-label="`${playsPart(i) ? 'Stop' : 'Play'} ${PART_NAMES[part.kind].toLowerCase()}`" @click="playsPart(i) ? stopPreview() : playPart(i)">{{ playsPart(i) ? 'Stop' : 'Play' }}</button>
          </div>
          <ModalSelectField label="Guitar track from" select-id="transcribeGuitarSource">
            <select id="transcribeGuitarSource" :value="state.guitarSource" @change="onGuitarSource">
              <option value="melody">Guitar, keys and other melody instruments</option>
              <option value="guitar">Only what sounds like a guitar</option>
            </select>
          </ModalSelectField>
        </section>

        <ModalSelectField label="Doubtful notes" select-id="transcribeSensitivity">
          <select id="transcribeSensitivity" :value="state.sensitivity" @change="onSensitivity">
            <option value="few">Leave out: fewer wrong notes</option>
            <option value="normal">Balanced</option>
            <option value="many">Keep: fewer missing notes</option>
          </select>
        </ModalSelectField>

        <section class="transcribe__beat" aria-labelledby="transcribeBeatHeading">
          <h3 id="transcribeBeatHeading" class="transcribe__heading">Beat</h3>
          <ModalSelectField label="Time signature" select-id="transcribeMeter">
            <select id="transcribeMeter" :value="`${state.meter.numerator}/${state.meter.denominator}`" @change="onMeter">
              <option v-for="meter in METERS" :key="meter" :value="meter">{{ meter }}</option>
            </select>
          </ModalSelectField>

          <fieldset class="transcribe__choice">
            <legend class="visually-hidden">Where the beat comes from</legend>
            <label><input id="transcribeTapped" v-model="state.beat" type="radio" value="tapped" @change="stopPreview" /> I tap along (follows a free tempo)</label>
            <label><input id="transcribeSteady" v-model="state.beat" type="radio" value="steady" @change="stopPreview" /> Steady tempo (played to a click)</label>
          </fieldset>

          <template v-if="state.beat === 'tapped'">
            <p class="transcribe__note">
              Tap <kbd>T</kbd>, <kbd>Space</kbd> or the button on every beat ({{ perBar }} per bar), starting on
              beat 1 of a bar. The rest after your last tap keeps its tempo.
            </p>
            <div class="transcribe__buttons">
              <button v-if="state.playing !== 'tapping'" id="transcribeStartTapping" type="button" class="modal-secondary-button" @click="startTapping">
                {{ state.taps.length > 0 ? 'Tap again' : 'Play and tap' }}
              </button>
              <template v-else>
                <button id="transcribeTap" type="button" class="modal-primary-button transcribe__tap" @pointerdown.prevent="tap($event.timeStamp)">Tap</button>
                <button id="transcribeTapDone" type="button" class="modal-secondary-button" @click="stopPreview">Done</button>
              </template>
              <span id="transcribeTaps" class="transcribe__note" aria-live="polite">{{ tapLabel }}</span>
            </div>
          </template>

          <template v-else>
            <div class="transcribe__buttons">
              <label for="transcribeTempo">Tempo ♩ =</label>
              <input id="transcribeTempo" type="number" :min="TEMPO_RANGE.min" :max="TEMPO_RANGE.max" step="any" :value="state.bpm" @change="onTempo" />
              <button id="transcribeHalve" type="button" class="modal-secondary-button" @click="chooseTempo(state.bpm / 2)">Half</button>
              <button id="transcribeDouble" type="button" class="modal-secondary-button" @click="chooseTempo(state.bpm * 2)">Double</button>
            </div>
            <div class="transcribe__buttons">
              <span id="transcribeBarNote">A bar starts at {{ barNoteLabel }}</span>
              <button id="transcribePreviousNote" type="button" class="modal-secondary-button" aria-label="Previous note" @click="stepBarNote(-1)">‹</button>
              <button id="transcribeNextNote" type="button" class="modal-secondary-button" aria-label="Next note" @click="stepBarNote(1)">›</button>
            </div>
          </template>

          <div class="transcribe__buttons">
            <button v-if="state.playing !== 'checking'" id="transcribeCheck" type="button" class="modal-secondary-button" :disabled="!beatKnown || state.playing != null" @click="startChecking">Listen with clicks</button>
            <button v-else type="button" class="modal-secondary-button" @click="stopPreview">Stop</button>
            <span v-if="state.playing && state.playing !== 'part'" class="transcribe__note">{{ formatDuration(state.position) }} of {{ formatDuration(state.duration) }}</span>
          </div>
        </section>

        <button id="transcribeCreate" type="button" class="modal-primary-button" :disabled="!beatKnown || state.playing === 'tapping'" @click="create">Create song</button>
        <p v-if="!beatKnown" class="transcribe__note">{{ missing }}</p>
      </template>

      <p v-if="state.error" id="transcribeError" class="transcribe__error" role="alert">{{ state.error }}</p>
    </div>
  </BaseModal>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import BaseModal from './BaseModal.vue'
import ModalSelectField from './ModalSelectField.vue'
import { useAnimationLoop, useDialogOpen } from '../composables/useDialogOpen'
import { stringNames, tuningPresets } from '../services/arrange/tunings'
import { closeDialog, DIALOGS } from '../services/dialogs/dialogs'
import { tapsNeeded, TEMPO_RANGE } from '../services/transcription/beatMap'
import { SPLIT_DOWNLOAD_MB } from '../services/transcription/separation'
import {
  chooseGuitarSource,
  chooseInstrument,
  chooseMeter,
  chooseRecordingKind,
  chooseSensitivity,
  chooseTempo,
  chooseTuning,
  closeRecording,
  createSong,
  openForTranscription,
  playPart,
  startChecking,
  startTapping,
  stepBarNote,
  stopPreview,
  tap,
  updatePosition,
} from '../services/transcription/transcriptionSession'
import {
  STANDARD_TUNINGS,
  transcriptionState as state,
  type GuitarSource,
  type RecordingKind,
  type Sensitivity,
  type TranscribedKind,
} from '../stores/transcriptionState'
import { tapsInBar } from '../utils/audioTimeMap'

/**
 * A recording of one guitar or bass, or of a band → a draft tab (`services/transcription/`). A trial: only
 * the dev server has it (`import.meta.env.DEV` in ModalsContainer and ExampleSongsModal).
 */

const METERS = ['4/4', '3/4', '2/4', '6/8', '12/8', '5/4', '7/8', '3/8']
const PART_NAMES: Record<TranscribedKind, string> = { guitar: 'Guitar', bass: 'Bass' }

const fileInput = ref<HTMLInputElement | null>(null)
const isOpen = useDialogOpen(DIALOGS.TRANSCRIBE.id)

function tunings(kind: TranscribedKind) {
  return tuningPresets([...STANDARD_TUNINGS[kind]]).map(({ key, label, tuning }) => ({
    label: key === 'current' ? `Standard (${stringNames(tuning)})` : label,
    tuning,
  }))
}
const playsPart = (index: number) => state.playing === 'part' && state.playingPart === index
const busy = computed(() => ['decoding', 'splitting', 'listening', 'creating'].includes(state.phase))
/** Progress is known (else the bar only shows that something is going on). */
const measured = computed(
  () => state.phase === 'listening' || (state.phase === 'splitting' && state.splitStep !== 'preparing'),
)
const busyLabel = computed(() => {
  if (state.phase === 'splitting') {
    if (state.splitStep === 'preparing') return 'Getting the model ready…'
    const task = state.splitStep === 'downloading' ? 'Loading the model…' : 'Splitting the instruments…'
    return `${task} ${Math.round(state.progress * 100)} %`
  }
  if (state.phase === 'creating') return 'Creating the song…'
  if (state.phase === 'decoding') return `Reading ${state.fileName}…`
  return `Listening for notes… ${Math.round(state.progress * 100)} %`
})
const perBar = computed(() => tapsInBar(state.meter.numerator, state.meter.denominator))
const beatKnown = computed(
  () =>
    state.parts.some((part) => part.use && part.notes.length > 0) &&
    (state.beat === 'steady' || state.taps.length >= tapsNeeded(state.meter)),
)
const missing = computed(() =>
  !state.parts.some((part) => part.use && part.notes.length > 0)
    ? 'No notes were heard. Try keeping doubtful notes, or another tuning.'
    : `Tap along for at least a bar (${tapsNeeded(state.meter)} taps) first.`,
)
const tapLabel = computed(() => {
  const count = state.taps.length
  if (count === 0) return state.playing === 'tapping' ? 'Waiting for the first tap…' : ''
  return `Bar ${Math.floor((count - 1) / perBar.value) + 1}, beat ${((count - 1) % perBar.value) + 1} · ${count} ${count === 1 ? 'tap' : 'taps'}`
})
const barNoteLabel = computed(() => {
  const note = state.notes[state.barNote]
  return note == null ? '–' : `the note at ${note.start.toFixed(2)} s`
})

function formatDuration(seconds: number): string {
  const whole = Math.floor(seconds)
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`
}

function onFileChosen(event: Event): void {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  // So the same file can be chosen again.
  input.value = ''
  if (file != null) void openForTranscription(file)
}

const valueOf = (event: Event) => (event.target as HTMLSelectElement).value
const onRecording = (event: Event) => chooseRecordingKind(valueOf(event) as RecordingKind)
const onGuitarSource = (event: Event) => chooseGuitarSource(valueOf(event) as GuitarSource)
const onKind = (event: Event) => chooseInstrument(0, valueOf(event) as TranscribedKind)
const onTuning = (index: number, event: Event) => chooseTuning(index, valueOf(event).split(',').map(Number))
const onSensitivity = (event: Event) => chooseSensitivity(valueOf(event) as Sensitivity)
function onTempo(event: Event): void {
  const input = event.target as HTMLInputElement
  chooseTempo(Number(input.value))
  // Shows the tempo it snapped to, also when that is the one from before (no re-render then).
  input.value = String(state.bpm)
}
function onMeter(event: Event): void {
  const [numerator, denominator] = valueOf(event).split('/').map(Number)
  chooseMeter({ numerator, denominator })
}

async function create(): Promise<void> {
  if (await createSong()) closeDialog(DIALOGS.TRANSCRIBE)
}

// Before the editor's shortcuts (Space would start playback).
function onKey(event: KeyboardEvent): void {
  if (state.playing !== 'tapping') return
  if (event.key !== 't' && event.key !== 'T' && event.key !== ' ') return
  event.preventDefault()
  event.stopImmediatePropagation()
  if (!event.repeat) tap(event.timeStamp)
}
window.addEventListener('keydown', onKey, true)

useAnimationLoop(
  computed(() => isOpen.value && state.playing != null),
  updatePosition,
)

// Closed: the notes are kept for another try, the sound and a running recognition stop.
watch(isOpen, (open) => {
  if (open) return
  if (busy.value && state.phase !== 'creating') closeRecording()
  else stopPreview()
})
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKey, true)
  closeRecording()
})
</script>

<style scoped>
.transcribe {
  width: 100%;
  min-width: 0;
  font-size: var(--text-lg);
}

.transcribe__file {
  display: none;
}

.transcribe__row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 2fr);
  gap: 10px;
}

.transcribe__row--file {
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
}

.transcribe__name {
  display: grid;
  min-width: 0;
  margin: 0;
}

.transcribe__name strong {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.transcribe__note {
  margin: 0;
  color: var(--color-text-muted);
  font-size: var(--text-sm);
  line-height: 1.4;
}

.transcribe__progress {
  width: 100%;
}

.transcribe__beat {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 10px;
}

.transcribe__part {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) auto;
  align-items: center;
  gap: 8px;
}

.transcribe__part select {
  padding-left: var(--control-padding-x);
}

.transcribe__heading {
  margin: 0;
  font-size: var(--text-lg);
}

.transcribe__choice {
  display: grid;
  gap: 4px;
  margin: 0;
  padding: 0;
  border: 0;
}

.transcribe__buttons {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

/* By id: the dialogs' own input rules make every field full width. */
#transcribeTempo {
  width: 84px;
}

.transcribe__tap {
  min-width: 120px;
  min-height: 44px;
  touch-action: manipulation;
}

.transcribe__error {
  margin: 0;
  color: var(--color-danger);
}
</style>
