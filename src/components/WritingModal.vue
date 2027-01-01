<template>
  <BaseModal :modal-id="DIALOGS.WRITING.id">
    <template #title>Write a part</template>
    <div class="writing">
      <section class="writing__section" aria-labelledby="writingHarmonyHeading">
        <h3 id="writingHarmonyHeading" class="writing__heading">Harmony for the melody</h3>
        <div class="writing__row">
          <div class="modal-field modal-field-compact writing__grow">
            <label for="writingTrack">Part</label>
            <select id="writingTrack" v-model.number="trackId">
              <option v-for="one in tracks" :key="one.id" :value="one.id">{{ one.name }}</option>
            </select>
          </div>
          <div class="modal-field modal-field-compact">
            <label for="writingInterval">Interval</label>
            <select id="writingInterval" v-model="interval">
              <option value="third">Thirds</option>
              <option value="sixth">Sixths</option>
              <option value="octave">Octaves</option>
            </select>
          </div>
          <div class="modal-field modal-field-compact">
            <label for="writingDirection">Where</label>
            <select id="writingDirection" v-model.number="direction">
              <option :value="1">above</option>
              <option :value="-1">below</option>
            </select>
          </div>
        </div>
        <div class="writing__row">
          <div class="modal-field modal-field-compact writing__grow">
            <label for="writingKey">In the key of</label>
            <select id="writingKey" v-model="keyChoice">
              <option value="bars">each bar's key signature ({{ barKeyLabel }})</option>
              <option v-for="one in KEYS" :key="one.value" :value="one.value">{{ one.label }}</option>
            </select>
          </div>
        </div>
        <div class="writing__row writing__row--wrap">
          <div class="modal-checkbox-row">
            <input id="writingScopeSelection" v-model="scope" type="radio" value="selection" name="writingScope"
              :disabled="!hasSelection" />
            <label for="writingScopeSelection">Selected beats</label>
          </div>
          <div class="modal-checkbox-row">
            <input id="writingScopeTrack" v-model="scope" type="radio" value="track" name="writingScope" />
            <label for="writingScopeTrack">The whole part</label>
          </div>
          <span class="writing__divider" aria-hidden="true"></span>
          <div class="modal-checkbox-row">
            <input id="writingToVoice" v-model="target" type="radio" value="voice" name="writingTarget" />
            <label for="writingToVoice">into voice {{ otherVoice + 1 }}</label>
          </div>
          <div class="modal-checkbox-row">
            <input id="writingToTrack" v-model="target" type="radio" value="track" name="writingTarget" />
            <label for="writingToTrack">as a new track</label>
          </div>
        </div>
        <p class="writing__hint">Each beat's top note gets a second note {{ intervalText }}, major or minor as the key has it. Rests stay rests.</p>
        <div class="writing__actions">
          <button id="writingHarmonize" type="button" class="modal-primary-button" :disabled="busy || tracks.length === 0"
            @click="runHarmonize">Harmonize</button>
        </div>
      </section>

      <section class="writing__section" aria-labelledby="writingBassHeading">
        <h3 id="writingBassHeading" class="writing__heading">Bass line from the chords</h3>
        <div class="writing__row writing__row--wrap" role="radiogroup" aria-label="Bass style">
          <div v-for="one in STYLES" :key="one.value" class="modal-checkbox-row">
            <input :id="`writingBass-${one.value}`" v-model="bassStyle" type="radio" :value="one.value" name="writingBass" />
            <label :for="`writingBass-${one.value}`">{{ one.label }}</label>
          </div>
        </div>
        <p id="writingBassSource" class="writing__hint">{{ bassSource }}</p>
        <div class="writing__actions">
          <button id="writingBass" type="button" class="modal-secondary-button" :disabled="busy || !(chordLine || chordSource != null)"
            @click="runBass">Add bass track</button>
        </div>
      </section>

      <p v-if="error" id="writingError" class="writing__status" role="alert">{{ error }}</p>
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
import { showNotification } from '../stores/notificationState'
import Song from '../stores/song'
import { isDrumTrack } from '../services/drumMixer'
import { orderedRange } from '../services/editor/rangeSelection'
import { keyAt } from '../services/harmonyContext'
import { keyFromSignature, keyName, type HarmonyInterval, type MusicalKey } from '../utils/musicTheory'
import { harmonize, harmonyVoice, type HarmonyScope, type HarmonyTarget, type WritingResult } from '../services/writing/harmonize'
import { hasChordLine } from '../utils/chordLine'
import { addBassLine, chordTrack } from '../services/writing/bassLine'
import type { BassStyle } from '../services/writing/bassPattern'

/**
 * Writing helpers (audit Big win 44): a harmony for the melody (thirds, sixths, octaves in the
 * key) into the other voice or a new track, and a bass track from the chord names.
 */
const handler = getDialogHandler<PlainModalHandler<{ trackId?: number }>>(DIALOGS.WRITING.id)

/** Every key once (5 flats to 6 sharps), major then minor. */
const KEYS = [false, true].flatMap((minor) =>
  Array.from({ length: 12 }, (_, i) => {
    const key = keyFromSignature(i - 5, minor)
    return { value: `${key.tonic}:${minor ? 'm' : ''}`, label: keyName(key), key }
  }),
)

const STYLES: { value: BassStyle; label: string }[] = [
  { value: 'roots', label: 'Roots, held' },
  { value: 'rootFifth', label: 'Root and fifth' },
  { value: 'walking', label: 'Walking (a note a beat)' },
]

const tracks = computed(() =>
  Song.tracks.flatMap((track, id) => (isDrumTrack(id) ? [] : [{ id, name: track.name || `Track ${id + 1}` }])),
)
const trackId = ref(0)
const interval = ref<HarmonyInterval>('third')
const direction = ref<1 | -1>(1)
const keyChoice = ref('bars')
const scope = ref<HarmonyScope>('track')
const target = ref<HarmonyTarget>('voice')
const bassStyle = ref<BassStyle>('rootFifth')
const hasSelection = ref(false)
const busy = ref(false)
const error = ref('')
const chordSource = ref<number | null>(null)
/** the song has a chord line: the bass follows that */
const chordLine = ref(false)

const intervalText = computed(() => {
  const where = direction.value === 1 ? 'above' : 'below'
  return interval.value === 'octave' ? `an octave ${where}` : `a ${interval.value} ${where}`
})

/** The voice the harmony goes to (voice 2 under voice 1). */
const otherVoice = computed(() => {
  const range = orderedRange()
  const voiceId = scope.value === 'selection' && range != null ? range[0].voiceId
    : trackId.value === Song.currentTrackId ? Song.currentVoiceId : 0
  return harmonyVoice(voiceId)
})

const barKeyLabel = computed(() => {
  const range = orderedRange()
  const first = scope.value === 'selection' && range != null ? range[0].blockId : 0
  return keyName(keyAt(first))
})

const chosenKey = computed<MusicalKey | null>(() => KEYS.find((one) => one.value === keyChoice.value)?.key ?? null)

const bassSource = computed(() => {
  const about = 'a new 4-string bass track. Slash chords (C/E) play the note after the slash.'
  if (chordLine.value) return `Follows the song’s chord line; ${about}`
  if (chordSource.value == null) return 'The song has no chords yet: write them on the chord line or above the beats first.'
  const name = Song.tracks[chordSource.value]?.name || `Track ${chordSource.value + 1}`
  return `Follows the chord names on ${name}; ${about}`
})

function reset(): void {
  const first = tracks.value[0]?.id ?? 0
  const wanted = handler.params.value?.trackId ?? Song.currentTrackId
  trackId.value = tracks.value.some((one) => one.id === wanted) ? wanted : first
  error.value = ''
  keyChoice.value = 'bars'
  const range = orderedRange()
  hasSelection.value = range != null && range[0].trackId === trackId.value
  scope.value = hasSelection.value ? 'selection' : 'track'
  chordSource.value = chordTrack()
  chordLine.value = hasChordLine(Song.measureMeta)
}

watch(() => isDialogOpen(DIALOGS.WRITING.id), (open) => open && reset(), { immediate: true })
watch(trackId, () => {
  const range = orderedRange()
  hasSelection.value = range != null && range[0].trackId === trackId.value
  if (!hasSelection.value) scope.value = 'track'
})

function report(prefix: string, result: WritingResult): void {
  const parts = [`${result.notes} note${result.notes === 1 ? '' : 's'} written`]
  if (result.folded > 0) parts.push(`${result.folded} moved an octave to fit`)
  if (result.dropped > 0) parts.push(`${result.dropped} left out (no string free)`)
  showNotification(`${prefix}: ${parts.join(', ')}.`, result.dropped > 0 ? 'error' : 'info')
}

function run(action: () => WritingResult, prefix: string): void {
  error.value = ''
  busy.value = true
  try {
    const result = action()
    if (result.error) {
      error.value = result.error
      return
    }
    report(prefix, result)
    handler.closeModal()
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : String(failure)
  } finally {
    busy.value = false
  }
}

function runHarmonize(): void {
  run(() => harmonize({
    trackId: trackId.value,
    scope: scope.value,
    interval: interval.value,
    direction: direction.value,
    key: chosenKey.value,
    target: target.value,
  }), `Harmony in ${interval.value === 'octave' ? 'octaves' : `${interval.value}s`}`)
}

function runBass(): void {
  run(() => addBassLine(bassStyle.value), 'Bass line')
}
</script>

<style scoped>
.writing {
  display: flex;
  flex-direction: column;
  gap: 12px;
  width: min(520px, calc(100vw - 66px));
}

.writing__section {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.writing__section + .writing__section {
  padding-top: 10px;
  border-top: 1px solid var(--color-border);
}

.writing__heading {
  margin: 0;
  color: var(--color-text-muted);
  font-size: 12px;
  font-weight: 600;
}

.writing__row {
  display: flex;
  align-items: flex-end;
  gap: 12px;
}

.writing__row > .modal-field {
  min-width: 0;
}

.writing__row--wrap {
  flex-wrap: wrap;
  align-items: center;
}

.writing__row--wrap label {
  white-space: nowrap;
}

.writing__grow {
  flex: 1;
  min-width: 0;
}

.writing__divider {
  width: 1px;
  height: 18px;
  background: var(--color-border);
}

.writing__hint,
.writing__status {
  margin: 0;
  color: var(--color-text-muted);
  font-size: 12px;
  line-height: 1.4;
}

.writing__status {
  color: var(--color-danger);
}

.writing__actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}

@media (max-width: 899px) {
  .writing {
    width: auto;
  }

  .writing__divider {
    display: none;
  }
}
</style>

<style>
/* Wider than the shared dialog maximum (420 px), like the Arrange dialog. */
@media (min-width: 900px) {
  #writingModal.modal {
    max-width: min(560px, calc(100vw - 32px));
  }
}
</style>
