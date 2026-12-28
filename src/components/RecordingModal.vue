<template>
  <BaseModal :modal-id="DIALOGS.RECORDING.id" resize="x">
    <template #title>Play along with a recording</template>
    <div class="modal-stack recording">
      <input
        id="recordingFileInput"
        ref="fileInput"
        type="file"
        accept="audio/*,.mp3,.wav,.ogg,.oga,.opus,.flac,.m4a,.aac,.webm"
        class="recording__file"
        tabindex="-1"
        aria-hidden="true"
        @change="onFileChosen"
      />

      <template v-if="!link || session.status === 'none'">
        <p class="recording__note">
          Load a recording of this song (MP3, WAV, Ogg, FLAC, M4A) and play the tab along with it: line up its
          bars once, then the recording sets the tempo, loops with you and slows down without changing pitch.
          It stays in this browser; nothing is uploaded.
        </p>
        <div class="recording__actions">
          <button id="recordingOpen" type="button" class="modal-primary-button" @click="chooseFile">Open a recording…</button>
        </div>
      </template>

      <template v-else>
        <div class="recording__file-row">
          <div class="recording__file-name">
            <strong id="recordingName">{{ link.name }}</strong>
            <span class="recording__note">{{ formatTime(link.duration) }}</span>
          </div>
          <button id="recordingReplace" type="button" class="modal-secondary-button" :disabled="busy" @click="chooseFile">Open another…</button>
          <button id="recordingRemove" type="button" class="modal-secondary-button" :disabled="busy" @click="removeRecording">Remove</button>
        </div>

        <p v-if="session.message" class="recording__note" :class="{ 'recording__error': session.status === 'error' || session.status === 'missing' }" :role="session.status === 'error' ? 'alert' : 'status'">
          {{ session.message }}
        </p>
        <div v-if="session.status === 'missing' || session.status === 'error'" class="recording__actions">
          <button type="button" class="modal-primary-button" @click="chooseFile">Open the file…</button>
        </div>

        <template v-if="session.status === 'ready'">
          <div class="recording__row">
            <label class="recording__check">
              <input id="recordingEnabled" type="checkbox" :checked="link.enabled" :disabled="session.tapping" @change="setEnabled(($event.target as HTMLInputElement).checked)" />
              Play the recording with the song (it sets the tempo)
            </label>
            <button id="recordingPlay" type="button" class="modal-primary-button recording__play" :disabled="session.tapping" @click="togglePlay">
              {{ playing ? 'Stop' : 'Play' }}
            </button>
          </div>

          <div class="recording__mix">
            <label class="recording__level">
              <span>Recording</span>
              <input id="recordingVolume" v-model.number="link.volume" type="range" min="0" max="1" step="0.05" :aria-valuetext="link.muted ? 'Muted' : percent(link.volume)" @input="setMuted(false)" />
              <span class="recording__value">{{ link.muted ? 'Muted' : percent(link.volume) }}</span>
            </label>
            <label class="recording__level">
              <span>Song's tracks</span>
              <input id="recordingSongVolume" v-model.number="link.songVolume" type="range" min="0" max="1" step="0.05" :aria-valuetext="percent(link.songVolume)" />
              <span class="recording__value">{{ percent(link.songVolume) }}</span>
            </label>
          </div>

          <section class="recording__sync" aria-labelledby="recordingSyncTitle">
            <h3 id="recordingSyncTitle" class="recording__title">Line up the bars</h3>
            <p id="recordingSummary" class="recording__note">{{ summary }}</p>

            <RecordingWaveform ref="waveform" />
            <p class="recording__note">
              Drag a bar line to where that bar starts in the recording; the bars in between spread out evenly.
              Double-click a line you set to let it go. Click the waveform to go to that bar.
            </p>

            <div v-if="!session.tapping" class="recording__tools">
              <div class="recording__selected" role="group" aria-label="Selected bar line">
                <span id="recordingSelectedBar">Bar {{ selectedLabel }}</span>
                <button type="button" class="modal-secondary-button" aria-label="Previous bar line" @click="selectBar(-1)">‹</button>
                <button type="button" class="modal-secondary-button" aria-label="Next bar line" @click="selectBar(1)">›</button>
                <button id="recordingNudgeEarlier" type="button" class="modal-secondary-button" @click="nudgeSelected(-0.01)">−10 ms</button>
                <button id="recordingNudgeLater" type="button" class="modal-secondary-button" @click="nudgeSelected(0.01)">+10 ms</button>
              </div>
              <div class="recording__buttons">
                <button id="recordingTap" type="button" class="modal-secondary-button" @click="beginTapping">Tap along…</button>
                <button type="button" class="modal-secondary-button" @click="startAtFirstSound">Bar 1 at the first sound</button>
                <button type="button" class="modal-secondary-button" @click="resetToWrittenTempo">Written tempo</button>
                <button type="button" class="modal-secondary-button" @click="nudgeAll(-0.01)">All bars −10 ms</button>
                <button type="button" class="modal-secondary-button" @click="nudgeAll(0.01)">All bars +10 ms</button>
              </div>
            </div>

            <div v-else class="recording__tapping" aria-live="polite">
              <p class="recording__note">
                Tap <kbd>T</kbd>, <kbd>Space</kbd> or the button on every beat, from the first beat of bar 1
                ({{ tapUnit }}). The recording plays from a little before bar 1.
              </p>
              <p id="recordingTapProgress" class="recording__tap-progress">
                {{ session.taps.length === 0 ? 'Waiting for the first tap…' : `Bar ${tapBarLabel}, beat ${session.tapBeat + 1} next · ${session.taps.length} taps` }}
              </p>
              <div class="recording__actions">
                <button id="recordingTapButton" type="button" class="modal-primary-button recording__tap-button" @pointerdown.prevent="onTapPointer">Tap</button>
                <button id="recordingTapDone" type="button" class="modal-secondary-button" :disabled="session.taps.length < 2" @click="finishTapping(true)">Done</button>
                <button type="button" class="modal-secondary-button" @click="finishTapping(false)">Cancel</button>
              </div>
            </div>
          </section>
        </template>
      </template>
    </div>
  </BaseModal>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import BaseModal from './BaseModal.vue'
import RecordingWaveform from './practice/RecordingWaveform.vue'
import { DIALOGS } from '../services/dialogs/dialogs'
import { useDialogOpen } from '../composables/useDialogOpen'
import { recordingLink } from '../stores/recordingState'
import { recordingSession as session } from '../stores/recordingSessionState'
import { songState } from '../stores/songState'
import { playbackTransportState } from '../stores/playbackTransportState'
import { playback } from '../services/playback'
import {
  barLines,
  mapTempo,
  moveBar,
  nudgeAll,
  openRecordingFile,
  removeRecording,
  resetToWrittenTempo,
  setEnabled,
  setMuted,
  startAtFirstSound,
  startRecordingSession,
  startTapping,
  stopTapping,
  tap,
} from '../services/recording/recordingSession'

/**
 * Play along with a recording (Big win 27): load a local audio file, line the song's bars up
 * with it (tap along or drag bar lines), mix it with the song's tracks. While it is on, the
 * recording drives the song clock (recordingSession.ts).
 */

startRecordingSession()

const isOpen = useDialogOpen(DIALOGS.RECORDING.id)
const fileInput = ref<HTMLInputElement | null>(null)
const waveform = ref<InstanceType<typeof RecordingWaveform> | null>(null)
const link = computed(() => recordingLink.current)
const busy = computed(() => session.status === 'loading' || session.tapping)
const playing = computed(() => playbackTransportState.isPlaying)

function percent(value: number): string {
  return `${Math.round(value * 100)} %`
}

function formatTime(seconds: number): string {
  const whole = Math.max(0, seconds)
  const minutes = Math.floor(whole / 60)
  return `${minutes}:${(whole - minutes * 60).toFixed(2).padStart(5, '0')}`
}

function chooseFile(): void {
  fileInput.value?.click()
}

function onFileChosen(event: Event): void {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (file != null) void openRecordingFile(file)
}

const lines = computed(() => {
  void session.mapVersion
  void songState.measureMeta.length
  return session.status === 'ready' ? barLines() : []
})

const summary = computed(() => {
  const first = lines.value[0]
  const tempo = (void session.mapVersion, session.status === 'ready' ? mapTempo() : null)
  if (first == null || tempo == null) return ''
  const anchors = lines.value.filter((line) => line.anchor).length
  const where = first.seconds >= 0 ? `Bar 1 starts at ${formatTime(first.seconds)}` : `Bar 1 is ${formatTime(-first.seconds)} before the recording starts`
  const bpm = Math.round(tempo.recorded)
  const written = Math.round(tempo.written)
  const pace = bpm === written ? `the written ${written} BPM` : `about ${bpm} BPM (written ${written})`
  return `${where}, ${pace}; ${anchors} bar ${anchors === 1 ? 'line' : 'lines'} set.`
})

const selectedLine = computed(() => lines.value[session.selectedBar] ?? null)
const selectedLabel = computed(() => {
  const line = selectedLine.value
  if (line == null) return '–'
  const earlier = lines.value.slice(0, line.index).filter((other) => other.blockId === line.blockId).length
  return earlier > 0 ? `${line.blockId + 1} (time ${earlier + 1})` : String(line.blockId + 1)
})

function selectBar(step: number): void {
  const next = Math.min(lines.value.length - 1, Math.max(0, session.selectedBar + step))
  session.selectedBar = next
  const line = lines.value[next]
  if (line != null) waveform.value?.reveal(line.seconds)
}

function nudgeSelected(seconds: number): void {
  const line = selectedLine.value
  if (line == null) return
  moveBar(line.index, line.seconds + seconds)
  waveform.value?.reveal(line.seconds + seconds)
}

function togglePlay(): void {
  playback.togglePlayback()
}

// ----- tapping

const tapUnit = computed(() => {
  const meta = songState.measureMeta[0]
  if (meta == null) return 'every quarter note'
  if (meta.denominator >= 8 && meta.numerator % 3 === 0 && meta.numerator > 3) return `${meta.numerator / 3} taps per bar of ${meta.numerator}/${meta.denominator}`
  return `${meta.denominator === 2 ? meta.numerator * 2 : meta.numerator} taps per bar of ${meta.numerator}/${meta.denominator}`
})

const tapBarLabel = computed(() => {
  const line = lines.value[session.tapBar]
  return line == null ? '–' : String(line.blockId + 1)
})

function onTapKey(event: KeyboardEvent): void {
  if (!session.tapping) return
  if (event.key === 't' || event.key === 'T' || event.key === ' ') {
    // before the editor's shortcuts (Space would start playback)
    event.preventDefault()
    event.stopImmediatePropagation()
    if (!event.repeat) tap(event.timeStamp)
  } else if (event.key === 'Escape') {
    event.preventDefault()
    event.stopImmediatePropagation()
    finishTapping(false)
  }
}

function onTapPointer(event: PointerEvent): void {
  tap(event.timeStamp)
}

async function beginTapping(): Promise<void> {
  window.addEventListener('keydown', onTapKey, true)
  await startTapping()
}

function finishTapping(keep: boolean): void {
  window.removeEventListener('keydown', onTapKey, true)
  stopTapping(keep)
}

watch(isOpen, (open) => {
  if (!open && session.tapping) finishTapping(false)
})

onBeforeUnmount(() => window.removeEventListener('keydown', onTapKey, true))
</script>

<style scoped>
.recording {
  width: 100%;
  font-size: var(--text-lg);
  line-height: 1.4;
}

.recording__file {
  display: none;
}

.recording__note {
  margin: 0;
  font-size: var(--text-sm);
  color: var(--color-text-muted);
}

.recording__error {
  color: var(--color-danger);
}

.recording__actions,
.recording__buttons,
.recording__selected {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.recording__file-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.recording__file-name {
  display: grid;
  flex: 1;
  min-width: 0;
}

.recording__file-name strong {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.recording__row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.recording__check {
  display: flex;
  align-items: center;
  gap: 6px;
}

.recording__play {
  min-width: 72px;
}

.recording__mix {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px 16px;
}

.recording__level {
  display: grid;
  grid-template-columns: auto 1fr auto;
  align-items: center;
  gap: 8px;
}

.recording__value {
  min-width: 3.5em;
  text-align: right;
  font-variant-numeric: tabular-nums;
  color: var(--color-text-muted);
}

.recording__sync {
  display: grid;
  gap: 8px;
  padding-top: 10px;
  border-top: 1px solid var(--color-border);
}

.recording__title {
  margin: 0;
  font-size: var(--text-md, 1rem);
}

.recording__tools {
  display: grid;
  gap: 8px;
}

.recording__selected span {
  min-width: 5.5em;
  font-weight: 600;
}

.recording__tapping {
  display: grid;
  gap: 8px;
}

.recording__tap-progress {
  margin: 0;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.recording__tap-button {
  min-width: 120px;
  min-height: 44px;
}

@media (max-width: 600px) {
  .recording__mix {
    grid-template-columns: 1fr;
  }
}
</style>
