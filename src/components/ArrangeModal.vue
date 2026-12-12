<template>
  <BaseModal :modal-id="DIALOGS.ARRANGE.id">
    <template #title>Arrange for my hands</template>
    <div class="arrange">
      <div class="arrange__part">
        <div class="modal-field modal-field-compact">
          <label for="arrangeTrack">Part</label>
          <select id="arrangeTrack" v-model.number="trackId">
            <option v-for="one in tracks" :key="one.id" :value="one.id">{{ one.name }}</option>
          </select>
        </div>
        <p class="arrange__hint" id="arrangeTuningNow">
          Now: {{ tuningName(currentTuning, currentCapo) }}
        </p>
      </div>

      <section class="arrange__section" aria-labelledby="arrangeTuningHeading">
        <h3 id="arrangeTuningHeading" class="arrange__heading">Tuning and capo, same sound</h3>
        <div class="arrange__row">
          <div class="modal-field modal-field-compact arrange__grow">
            <label for="arrangeTuning">Tuning</label>
            <select id="arrangeTuning" v-model="tuningKey">
              <option v-for="preset in presets" :key="preset.key" :value="preset.key">{{ preset.label }}</option>
            </select>
          </div>
          <div class="modal-field modal-field-compact">
            <label for="arrangeCapo">Capo</label>
            <select id="arrangeCapo" v-model.number="capo">
              <option v-for="fret in 13" :key="fret" :value="fret - 1">{{ fret - 1 === 0 ? 'none' : fret - 1 }}</option>
            </select>
          </div>
        </div>
        <p id="arrangeRetunePreview" class="arrange__status" :class="{ 'arrange__status--warn': (preview?.dropped ?? 0) > 0 }" aria-live="polite">
          {{ previewLine }}
        </p>
        <div class="arrange__actions">
          <button id="arrangeRetune" type="button" class="modal-primary-button" :disabled="!tuningChanged || busy"
            @click="retune">Change tuning, keep the sound</button>
        </div>
      </section>

      <section class="arrange__section" aria-labelledby="arrangePositionHeading">
        <h3 id="arrangePositionHeading" class="arrange__heading">Same sound, other position</h3>
        <div class="arrange__row arrange__row--wrap">
          <div class="modal-checkbox-row">
            <input id="arrangeEasiest" v-model="positionMode" type="radio" value="easiest" name="arrangePosition" />
            <label for="arrangeEasiest">Easiest to play</label>
          </div>
          <div class="modal-checkbox-row">
            <input id="arrangeAround" v-model="positionMode" type="radio" value="around" name="arrangePosition" />
            <label for="arrangeAround">Around fret</label>
            <label class="visually-hidden" for="arrangeAroundFret">Fret</label>
            <input id="arrangeAroundFret" v-model.number="aroundFret" class="arrange__number" type="number" min="0"
              max="17" :disabled="positionMode !== 'around'" />
          </div>
        </div>
        <div class="arrange__row arrange__row--wrap">
          <div class="modal-checkbox-row">
            <input id="arrangeScopeSelection" v-model="scope" type="radio" value="selection" name="arrangeScope"
              :disabled="!hasSelection" />
            <label for="arrangeScopeSelection">Selected beats</label>
          </div>
          <div class="modal-checkbox-row">
            <input id="arrangeScopeTrack" v-model="scope" type="radio" value="track" name="arrangeScope" />
            <label for="arrangeScopeTrack">The whole part</label>
          </div>
        </div>
        <div class="arrange__actions">
          <button id="arrangeMove" type="button" class="modal-secondary-button" :disabled="busy" @click="move">Move notes</button>
        </div>
      </section>

      <section class="arrange__section" aria-labelledby="arrangeEasyHeading">
        <h3 id="arrangeEasyHeading" class="arrange__heading">Easy version, as a new track</h3>
        <div class="arrange__row">
          <div class="modal-field modal-field-compact arrange__grow">
            <label for="arrangeEasyRhythm">Rhythm</label>
            <select id="arrangeEasyRhythm" v-model.number="easyGrid">
              <option :value="8">Eighth notes</option>
              <option :value="16">Quarter notes</option>
            </select>
          </div>
          <div class="modal-field modal-field-compact arrange__grow">
            <label for="arrangeEasyNotes">Chords</label>
            <select id="arrangeEasyNotes" v-model="easyKeep">
              <option value="bass-and-top">Bass and top note</option>
              <option value="top">Top note only</option>
            </select>
          </div>
        </div>
        <p class="arrange__hint">Fast fills drop out, every note moves to the nearest beat, open strings and the first frets first. The original stays.</p>
        <div class="arrange__actions">
          <button id="arrangeEasy" type="button" class="modal-secondary-button" :disabled="busy" @click="easy">Add easy version</button>
        </div>
      </section>

      <section class="arrange__section" aria-labelledby="arrangeKeyHeading">
        <h3 id="arrangeKeyHeading" class="arrange__heading">The song in another key (every part)</h3>
        <div class="arrange__row arrange__row--wrap">
          <div class="arrange__stepper" role="group" aria-label="Semitones">
            <button id="arrangeKeyDown" type="button" class="modal-secondary-button" aria-label="Half a step lower"
              :disabled="semitones <= -11" @click="semitones -= 1">−</button>
            <span id="arrangeKeyAmount" class="arrange__amount">{{ semitones > 0 ? '+' : '' }}{{ semitones }}</span>
            <button id="arrangeKeyUp" type="button" class="modal-secondary-button" aria-label="Half a step higher"
              :disabled="semitones >= 11" @click="semitones += 1">+</button>
          </div>
          <span id="arrangeKeyNames" class="arrange__hint">{{ keyNow }} → {{ keyThen }}</span>
        </div>
        <div v-if="semitones !== 0" class="arrange__row arrange__row--wrap">
          <div class="modal-field modal-field-compact">
            <label for="arrangeKeyCapo">Capo for {{ trackName }}</label>
            <select id="arrangeKeyCapo" v-model.number="keyCapo">
              <option v-for="option in capoOptions" :key="option.capo" :value="option.capo">{{ option.label }}</option>
            </select>
          </div>
          <p v-if="suggestion" id="arrangeCapoSuggestion" class="arrange__hint arrange__suggestion">{{ suggestion }}</p>
        </div>
        <div class="arrange__actions">
          <button id="arrangeTranspose" type="button" class="modal-secondary-button" :disabled="semitones === 0 || busy"
            @click="transpose">Transpose song</button>
        </div>
      </section>

      <p v-if="error" id="arrangeError" class="arrange__status arrange__status--warn" role="alert">{{ error }}</p>
    </div>
  </BaseModal>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import BaseModal from './BaseModal.vue'
import { DIALOGS } from '../services/dialogs/dialogs'
import { getDialogHandler } from '../services/dialogs/dialogHandlers'
import type { PlainModalHandler } from '../services/dialogs/baseModalHandler'
import { isDialogOpen } from '../stores/dialogState'
import Song from '../stores/song'
import { isDrumTrack } from '../services/drumMixer'
import { orderedRange } from '../services/editor/rangeSelection'
import { switchTrack } from '../services/editor/trackLoading'
import {
  addEasyVersion,
  moveToPosition,
  previewRetune,
  reportResult,
  retuneTrack,
  songChordNames,
  songKey,
  transposeSong,
  type ArrangeResult,
} from '../services/arrange/arrangeCommands'
import { tuningName, tuningPresets } from '../services/arrange/tunings'
import { keyLabel, suggestCapo, transposeChordName, transposeKeyFifths } from '../utils/songTranspose'

const handler = getDialogHandler<PlainModalHandler<{ trackId?: number }>>(DIALOGS.ARRANGE.id)

const tracks = computed(() =>
  Song.tracks.flatMap((track, id) => (isDrumTrack(id) ? [] : [{ id, name: track.name || `Track ${id + 1}` }])),
)
const trackId = ref(0)
const track = computed(() => Song.tracks[trackId.value])
const trackName = computed(() => tracks.value.find((one) => one.id === trackId.value)?.name ?? '')
const currentTuning = computed(() => track.value?.strings.slice(0, track.value.numStrings) ?? [])
const currentCapo = computed(() => track.value?.capo ?? 0)

const presets = computed(() => tuningPresets(currentTuning.value))
const tuningKey = ref('current')
const capo = ref(0)
const busy = ref(false)
const error = ref('')

const positionMode = ref<'easiest' | 'around'>('easiest')
const aroundFret = ref(5)
const scope = ref<'selection' | 'track'>('track')
const easyGrid = ref(8)
const easyKeep = ref<'bass-and-top' | 'top'>('bass-and-top')
const semitones = ref(0)
const keyCapo = ref(0)

const hasSelection = ref(false)

function reset(): void {
  const first = tracks.value[0]?.id ?? 0
  const wanted = handler.params.value?.trackId ?? Song.currentTrackId
  trackId.value = tracks.value.some((one) => one.id === wanted) ? wanted : first
  tuningKey.value = 'current'
  capo.value = currentCapo.value
  semitones.value = 0
  error.value = ''
  const range = orderedRange()
  hasSelection.value = range != null && range[0].trackId === trackId.value
  scope.value = hasSelection.value ? 'selection' : 'track'
}

watch(() => isDialogOpen(DIALOGS.ARRANGE.id), (open) => open && reset(), { immediate: true })
watch(trackId, () => {
  tuningKey.value = 'current'
  capo.value = currentCapo.value
  const range = orderedRange()
  hasSelection.value = range != null && range[0].trackId === trackId.value
  if (!hasSelection.value) scope.value = 'track'
})

const targetTuning = computed(
  () => presets.value.find((preset) => preset.key === tuningKey.value)?.tuning ?? currentTuning.value,
)
const tuningChanged = computed(
  () => capo.value !== currentCapo.value || targetTuning.value.join() !== currentTuning.value.join(),
)

// The preview plans the whole part; wait until the choice settles.
const preview = ref<ArrangeResult | null>(null)
let previewTimer: ReturnType<typeof setTimeout> | null = null
watch(
  [trackId, targetTuning, capo, tuningChanged],
  () => {
    if (previewTimer != null) clearTimeout(previewTimer)
    preview.value = null
    if (!tuningChanged.value) return
    previewTimer = setTimeout(() => {
      preview.value = previewRetune(trackId.value, { tuning: [...targetTuning.value], capo: capo.value })
    }, 120)
  },
)

const previewLine = computed(() => {
  if (!tuningChanged.value) return 'Choose a tuning or capo: the notes move so the part sounds the same.'
  const result = preview.value
  if (result == null) return 'Working it out…'
  const parts = [`${result.moved} ${result.moved === 1 ? 'note changes' : 'notes change'} string or fret`]
  if (result.highestFret > 0) parts.push(`highest fret ${result.highestFret}`)
  if (result.folded > 0) parts.push(`${result.folded} out of range, moved an octave`)
  if (result.dropped > 0) parts.push(`${result.dropped} left out: no free string`)
  if (result.harmonics > 0) parts.push(`${result.harmonics} natural harmonics become fretted notes`)
  return `${parts.join(', ')}.`
})

const key = computed(() => songKey())
const keyNow = computed(() => keyLabel(key.value.fifths, key.value.minor))
const keyThen = computed(() => keyLabel(transposeKeyFifths(key.value.fifths, semitones.value), key.value.minor))

// Keeping the shapes means the capo moves with the key; it can't go below the nut.
const shapeCapo = computed(() => currentCapo.value + semitones.value)
const suggested = computed(() => {
  const flats = transposeKeyFifths(key.value.fifths, semitones.value) < 0
  const chords = songChordNames().map((name) => transposeChordName(name, semitones.value, flats))
  return chords.length > 0 ? suggestCapo(chords) : null
})
const capoOptions = computed(() =>
  Array.from({ length: 13 }, (_, value) => {
    const notes: string[] = []
    if (value === currentCapo.value) notes.push('as now, frets move')
    if (value === shapeCapo.value) notes.push('same shapes')
    if (suggested.value?.capo === value && value !== shapeCapo.value) notes.push('suggested')
    return { capo: value, label: `${value === 0 ? 'none' : value}${notes.length > 0 ? ` (${notes.join(', ')})` : ''}` }
  }),
)
watch(semitones, () => {
  keyCapo.value = shapeCapo.value >= 0 && shapeCapo.value <= 12 ? shapeCapo.value : currentCapo.value
})
const suggestion = computed(() => {
  const best = suggested.value
  if (best == null || best.openChords === 0) return ''
  const shapes = best.shapes.slice(0, 6).join(' ')
  return `Most open chords: capo ${best.capo} (${shapes}; ${best.openChords} of ${best.total} chords open).`
})

async function run(action: () => ArrangeResult | number | null, prefix: string): Promise<void> {
  error.value = ''
  busy.value = true
  try {
    const result = action()
    if (result == null) {
      error.value = 'Nothing to change here.'
      return
    }
    if (typeof result !== 'number') reportResult(prefix, result)
    handler.closeModal()
    // Show what changed (the easy version switches to its new track itself).
    if (typeof result !== 'number' && trackId.value !== Song.currentTrackId) switchTrack(trackId.value, 0, true)
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : String(failure)
  } finally {
    busy.value = false
  }
}

function retune() {
  void run(() => retuneTrack(trackId.value, { tuning: [...targetTuning.value], capo: capo.value }), 'New tuning')
}

function move() {
  const target = positionMode.value === 'around' ? Math.max(0, Math.min(17, aroundFret.value || 0)) : null
  void run(() => {
    const result = moveToPosition(trackId.value, scope.value, target)
    return result != null && result.moved === 0 ? null : result
  }, target == null ? 'Easiest position' : `Around fret ${target}`)
}

function easy() {
  void run(() => addEasyVersion(trackId.value, { grid: easyGrid.value, keep: easyKeep.value }), 'Easy version')
}

function transpose() {
  const capos = keyCapo.value !== currentCapo.value ? { [trackId.value]: keyCapo.value } : undefined
  void run(() => transposeSong({ semitones: semitones.value, capos }), `Transposed to ${keyThen.value}`)
}
</script>

<style scoped>
.arrange {
  display: flex;
  flex-direction: column;
  gap: 12px;
  width: min(520px, calc(100vw - 66px));
}

.arrange__part {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.arrange__section {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-top: 10px;
  border-top: 1px solid var(--color-border);
}

.arrange__heading {
  margin: 0;
  color: var(--color-text-muted);
  font-size: 12px;
  font-weight: 600;
}

.arrange__row {
  display: flex;
  align-items: flex-end;
  gap: 12px;
}

.arrange__row--wrap {
  flex-wrap: wrap;
  align-items: center;
}

.arrange__grow {
  flex: 1;
  min-width: 0;
}

.arrange__row--wrap label {
  white-space: nowrap;
}

.arrange__number {
  width: 64px;
  margin-left: 6px;
}

.arrange__stepper {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.arrange__stepper .modal-secondary-button {
  min-width: 34px;
  padding-inline: 8px;
}

.arrange__amount {
  min-width: 28px;
  font-weight: 600;
  text-align: center;
  font-variant-numeric: tabular-nums;
}

.arrange__hint,
.arrange__status {
  margin: 0;
  color: var(--color-text-muted);
  font-size: 12px;
  line-height: 1.4;
}

.arrange__suggestion {
  flex: 1;
  min-width: 180px;
}

.arrange__status--warn {
  color: var(--color-danger);
}

.arrange__actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}

.arrange__row > .modal-field {
  min-width: 0;
}

@media (max-width: 899px) {
  .arrange {
    width: auto;
  }
}
</style>

<style>
/* Wider than the shared dialog maximum (420 px): tuning names are long. */
@media (min-width: 900px) {
  #arrangeModal.modal {
    max-width: min(560px, calc(100vw - 32px));
  }
}
</style>
