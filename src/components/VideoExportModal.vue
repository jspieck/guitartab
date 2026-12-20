<template>
  <BaseModal :modal-id="DIALOGS.VIDEO_EXPORT.id">
    <template #title>Export video</template>
    <div class="modal-stack video-export">
      <div class="video-export__preview" :class="{ 'video-export__preview--portrait': state.aspect === 'portrait' }">
        <canvas id="videoExportPreview" ref="previewCanvas" aria-label="Preview of a video frame"></canvas>
        <span v-if="previewState !== 'ready'" class="video-export__preview-note">
          {{ previewState === 'none' ? 'No tab to show.' : 'Drawing the preview…' }}
        </span>
      </div>
      <div class="video-export__preview-switch" role="group" aria-label="Preview">
        <button
          type="button"
          :class="{ 'is-active': !previewTitle }"
          :aria-pressed="!previewTitle"
          @click="previewTitle = false"
        >Playing</button>
        <button
          type="button"
          :class="{ 'is-active': previewTitle }"
          :aria-pressed="previewTitle"
          :disabled="!state.titleCard"
          @click="previewTitle = true"
        >Title card</button>
      </div>

      <div class="video-export__columns">
        <fieldset class="video-export__group" :disabled="running">
          <legend class="video-export__legend">Picture</legend>
          <div class="modal-checkbox-row">
            <input id="videoExportLandscape" v-model="state.aspect" type="radio" value="landscape" name="videoExportAspect" />
            <label for="videoExportLandscape">Landscape 16:9</label>
          </div>
          <div class="modal-checkbox-row">
            <input id="videoExportPortrait" v-model="state.aspect" type="radio" value="portrait" name="videoExportAspect" />
            <label for="videoExportPortrait">Portrait 9:16 (phones)</label>
          </div>
          <div class="modal-checkbox-row">
            <input id="videoExportTitle" v-model="state.titleCard" type="checkbox" />
            <label for="videoExportTitle">Title card</label>
          </div>
          <div class="modal-checkbox-row">
            <input id="videoExportDock" v-model="state.dock" type="checkbox" :disabled="drumTrack" />
            <label for="videoExportDock">{{ drumTrack ? 'Fretboard (not for drums)' : 'Fretboard' }}</label>
          </div>
          <div class="modal-checkbox-row">
            <input id="videoExportWatermark" v-model="state.watermark" type="checkbox" />
            <label for="videoExportWatermark">"Made with SereneTab"</label>
          </div>
        </fieldset>

        <fieldset class="video-export__group" :disabled="running">
          <legend class="video-export__legend">Sound</legend>
          <div class="modal-checkbox-row">
            <input id="videoExportSong" v-model="state.range" type="radio" value="song" name="videoExportRange" />
            <label for="videoExportSong">Whole song</label>
          </div>
          <div class="modal-checkbox-row">
            <input
              id="videoExportLoop"
              v-model="state.range"
              type="radio"
              value="loop"
              name="videoExportRange"
              :disabled="loopLabel == null"
            />
            <label for="videoExportLoop">{{ loopLabel ?? 'The loop (none set)' }}</label>
          </div>
          <div class="modal-checkbox-row">
            <input id="videoExportRepeats" v-model="state.unrollRepeats" type="checkbox" />
            <label for="videoExportRepeats">Play repeats and jumps</label>
          </div>
          <div class="modal-checkbox-row">
            <input id="videoExportMetronome" v-model="state.metronome" type="checkbox" />
            <label for="videoExportMetronome">Metronome clicks</label>
          </div>
          <div class="modal-checkbox-row">
            <input id="videoExportCountIn" v-model="state.countIn" type="checkbox" />
            <label for="videoExportCountIn">Count-in bar</label>
          </div>
          <div v-if="practiceRate !== 1" class="modal-checkbox-row">
            <input id="videoExportSpeed" v-model="state.practiceSpeed" type="checkbox" />
            <label for="videoExportSpeed">At practice speed ({{ Math.round(practiceRate * 100) }} %)</label>
          </div>
        </fieldset>
      </div>

      <div class="video-export__row">
        <div class="modal-field modal-field-compact">
          <label for="videoExportQuality">Size</label>
          <select id="videoExportQuality" v-model="state.quality" :disabled="running">
            <option value="1080p">1080p (Full HD)</option>
            <option value="720p">720p (smaller file)</option>
          </select>
        </div>
        <div class="modal-field modal-field-compact">
          <label for="videoExportFormat">Format</label>
          <select id="videoExportFormat" v-model="state.container" :disabled="running">
            <option value="mp4" :disabled="formats != null && formats.mp4 == null">
              {{ formatLabel('mp4') }}
            </option>
            <option value="webm" :disabled="formats != null && formats.webm == null">
              {{ formatLabel('webm') }}
            </option>
          </select>
        </div>
      </div>

      <p class="video-export__hint">
        The shown track with its playhead, sounding as it plays here (mixer, amps, EQ).
        <template v-if="lengthLabel">Length about {{ lengthLabel }}.</template>
        Rendering runs in this tab and takes less time than the song.
      </p>
      <p v-if="noFormat" class="video-export__status video-export__status--error" role="status">
        This browser can't encode video. Try a current Chrome, Edge or Safari.
      </p>

      <div v-if="running" class="video-export__progress" aria-live="polite">
        <progress
          id="videoExportProgress"
          :value="Math.round(state.progress * 100)"
          max="100"
          :aria-label="phaseLabel"
        ></progress>
        <span class="video-export__status">{{ phaseLabel }}</span>
      </div>
      <p
        v-else-if="state.message"
        id="videoExportMessage"
        class="video-export__status"
        :class="{ 'video-export__status--error': state.phase === 'failed' }"
        role="status"
      >
        {{ state.message }}
      </p>

      <div class="modal-submit-row">
        <SubmitButton
          v-if="running"
          button-id="videoExportCancel"
          label="Cancel"
          variant="secondary"
          @submitInfo="cancel"
        />
        <SubmitButton
          v-else
          button-id="videoExportStart"
          label="Export"
          :disabled="noFormat"
          @submitInfo="start"
        />
      </div>
    </div>
  </BaseModal>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import BaseModal from './BaseModal.vue'
import SubmitButton from './SubmitButton.vue'
import { DIALOGS } from '../services/dialogs/dialogs'
import { videoExportRunning, videoExportState as state } from '../stores/videoExportState'
import { practiceState } from '../stores/practiceState'
import { selectionState } from '../stores/selectionState'
import { songState } from '../stores/songState'
import Song from '../stores/song'
import { currentLoopInterval } from '../services/editor/rangeSelection'
import { isDrumTrack } from '../services/drumMixer'
import { isDialogOpen } from '../stores/dialogState'

type ExportModule = typeof import('../services/videoExport/videoExport')
type PlanModule = typeof import('../services/audioExport/renderPlan')
type Formats = Awaited<ReturnType<ExportModule['availableFormats']>>

const exportModule = (): Promise<ExportModule> => import('../services/videoExport/videoExport')

const previewCanvas = ref<HTMLCanvasElement | null>(null)
const previewState = ref<'drawing' | 'ready' | 'none'>('drawing')
const previewTitle = ref(false)
const planModule = ref<PlanModule | null>(null)
const formats = ref<Formats | null>(null)

const running = computed(() => videoExportRunning())
const practiceRate = computed(() => practiceState.playbackRate)
const drumTrack = computed(() => {
  void songState.tracks
  return isDrumTrack(Song.currentTrackId)
})
const noFormat = computed(() => formats.value != null && formats.value.mp4 == null && formats.value.webm == null)

const loop = computed(() => {
  void selectionState.rangeStart
  void selectionState.rangeEnd
  return currentLoopInterval()
})
const loopLabel = computed(() => {
  const interval = loop.value
  if (interval == null) return null
  const first = interval.startBlock + 1
  const last = interval.endBlock + 1
  return first === last ? `The loop (bar ${first})` : `The loop (bars ${first}–${last})`
})

watch(loopLabel, (label) => {
  if (label == null && state.range === 'loop' && !running.value) state.range = 'song'
}, { immediate: true })

const lengthLabel = computed(() => {
  const plan = planModule.value
  if (plan == null) return ''
  void songState.measureMeta
  const result = plan.buildRenderPlan(Song.measureMeta, {
    range: state.range,
    loop: loop.value,
    unrollRepeats: state.unrollRepeats,
    countIn: state.countIn,
    playbackRate: state.practiceSpeed ? practiceRate.value : 1,
    songBpm: Song.bpm,
  })
  if (result.bars.length === 0) return ''
  return plan.formatDuration(result.duration + (state.titleCard ? 3 : 0))
})

const phaseLabel = computed(() => {
  const percent = `${Math.round(state.progress * 100)} %`
  if (state.phase === 'waiting') return state.message
  if (state.phase === 'audio') return `Rendering the sound… ${percent}`
  return `Filming… ${percent}`
})

function formatLabel(container: 'mp4' | 'webm'): string {
  const choice = formats.value?.[container]
  if (container === 'mp4') {
    if (formats.value != null && choice == null) return 'MP4 (not in this browser)'
    return choice?.audio === 'opus' ? 'MP4 (H.264, Opus sound)' : 'MP4 (H.264, plays everywhere)'
  }
  if (formats.value != null && choice == null) return 'WebM (not in this browser)'
  return `WebM (${choice?.videoKind === 'vp8' ? 'VP8' : 'VP9'}, Opus)`
}

async function refreshFormats(): Promise<void> {
  const module = await exportModule()
  const found = await module.availableFormats(state.aspect, state.quality)
  formats.value = found
  if (found[state.container] == null) {
    const other = state.container === 'mp4' ? 'webm' : 'mp4'
    if (found[other] != null) state.container = other
  }
}

let drawing = false
let drawAgain = false

async function drawPreview(): Promise<void> {
  const canvas = previewCanvas.value
  if (canvas == null) return
  if (drawing) {
    drawAgain = true
    return
  }
  drawing = true
  try {
    const module = await exportModule()
    const shown = await module.drawVideoPreview(canvas, previewTitle.value && state.titleCard)
    previewState.value = shown ? 'ready' : 'none'
  } catch (error) {
    console.error('Video preview failed', error)
    previewState.value = 'none'
  } finally {
    drawing = false
    if (drawAgain) {
      drawAgain = false
      void drawPreview()
    }
  }
}

watch(
  () => [state.aspect, state.quality, state.titleCard, state.dock, state.watermark, state.range, state.countIn, state.unrollRepeats, previewTitle.value],
  () => void drawPreview(),
)
watch(() => [state.aspect, state.quality], () => void refreshFormats())
watch(() => state.titleCard, (on) => {
  if (!on) previewTitle.value = false
})

async function releasePreview(): Promise<void> {
  ;(await exportModule()).releaseVideoPreview()
}

// The dialog stays mounted when closed: compose the sheet again on every opening (the song
// may have changed) and let it go on closing.
watch(
  () => isDialogOpen(DIALOGS.VIDEO_EXPORT.id),
  async (open) => {
    await releasePreview()
    if (!open) return
    previewState.value = 'drawing'
    await Promise.all([refreshFormats(), drawPreview()])
  },
)

// the first opening mounts the dialog (the canvas exists from here on)
onMounted(async () => {
  await Promise.all([refreshFormats(), drawPreview()])
  planModule.value = await import('../services/audioExport/renderPlan')
})

onBeforeUnmount(() => void releasePreview())

async function start(): Promise<void> {
  void (await exportModule()).startVideoExport()
}

async function cancel(): Promise<void> {
  ;(await exportModule()).cancelVideoExport()
}
</script>

<style scoped>
.video-export {
  width: min(520px, calc(100vw - 66px));
}

.video-export__preview {
  position: relative;
  display: flex;
  justify-content: center;
  align-items: center;
  height: 220px;
  background: var(--color-bg);
  border: 1px solid var(--color-border);
  border-radius: 6px;
  overflow: hidden;
}

.video-export__preview canvas {
  max-width: 100%;
  max-height: 100%;
  box-shadow: 0 1px 4px color-mix(in srgb, var(--gray-1000) 18%, transparent);
}

.video-export__preview--portrait {
  height: 300px;
}

.video-export__preview-note {
  position: absolute;
  color: var(--color-text-muted);
  font-size: 13px;
}

.video-export__preview-switch {
  display: flex;
  gap: 4px;
  justify-content: center;
}

.video-export__preview-switch button {
  padding: 2px 10px;
  border: 1px solid var(--color-border);
  border-radius: 999px;
  background: var(--color-surface);
  color: var(--color-text-secondary);
  font-size: 12px;
  cursor: pointer;
}

.video-export__preview-switch button.is-active {
  background: var(--color-accent);
  border-color: var(--color-accent);
  color: var(--color-on-accent);
}

.video-export__preview-switch button:disabled {
  color: var(--color-text-faint);
  cursor: default;
}

.video-export__columns {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 16px;
}

@media (max-width: 520px) {
  .video-export__columns {
    grid-template-columns: 1fr;
  }
}

.video-export__group {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 0;
  padding: 0;
  border: 0;
  min-width: 0;
}

.video-export__legend {
  margin-bottom: 4px;
  padding: 0;
  color: var(--color-text-muted);
  font-size: 12px;
  font-weight: 600;
}

.video-export__row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}

.video-export select {
  width: 100%;
  min-width: 0;
}

.video-export__hint {
  margin: 0;
  color: var(--color-text-muted);
  font-size: 12px;
  line-height: 1.4;
}

.video-export__progress {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.video-export__progress progress {
  width: 100%;
  height: 8px;
  accent-color: var(--color-accent);
}

.video-export__status {
  margin: 0;
  color: var(--color-text-secondary);
  font-size: 13px;
}

.video-export__status--error {
  color: var(--color-danger);
}
</style>
