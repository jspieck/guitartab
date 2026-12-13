<template>
  <BaseModal :modal-id="DIALOGS.JAM.id">
    <template #title>Jam: backing tracks</template>
    <div class="jam">
      <section class="jam__chords" aria-labelledby="jamChordsHeading">
        <h3 id="jamChordsHeading" class="jam__heading">Chords</h3>

        <div class="jam__key">
          <label for="jamKey">Key</label>
          <select id="jamKey" v-model.number="form.keyTonic">
            <option v-for="(name, pc) in NOTE_NAMES" :key="name" :value="pc">{{ name }}</option>
          </select>
          <label class="visually-hidden" for="jamKeyMode">Major or minor</label>
          <select id="jamKeyMode" v-model="form.keyMinor">
            <option :value="false">major</option>
            <option :value="true">minor</option>
          </select>
        </div>

        <div id="jamPalette" class="jam__palette" role="group" :aria-label="`Chords in ${keyLabel}: click to add`">
          <!-- The name is the visible text (chord and degree); the group says what a click does. -->
          <button v-for="chord in palette.diatonic" :key="chord.name" type="button" class="jam__chord"
            :title="`Add ${chord.name} (${chord.degree} in ${keyLabel})`" @click="addChord(chord.name)">
            <span class="jam__chord-name">{{ chord.name }}</span>
            <span class="jam__chord-degree">{{ chord.degree }}</span>
          </button>
        </div>
        <div id="jamPaletteExtra" class="jam__palette jam__palette--extra" role="group"
          aria-label="Chords from outside the key: click to add">
          <span class="jam__hint" aria-hidden="true">Also:</span>
          <button v-for="chord in palette.extra" :key="chord.name" type="button" class="jam__chord jam__chord--small"
            :title="`Add ${chord.name} (${chord.degree})`" @click="addChord(chord.name)">{{ chord.name }}</button>
        </div>

        <div id="jamNextChords" class="jam__palette jam__palette--extra" role="group"
          :aria-label="`${nextLabel}: click to add`">
          <span class="jam__hint" aria-hidden="true">{{ nextLabel }}:</span>
          <button v-for="chord in nextChords" :key="chord.name" type="button" class="jam__chord jam__chord--small"
            :title="`Add ${chord.name}${chord.degree ? ` (${chord.degree})` : ''}`" @click="addChord(chord.name)">{{ chord.name }}</button>
        </div>

        <div class="modal-field modal-field-compact jam__field">
          <label for="jamProgression">Chord progression</label>
          <textarea
            id="jamProgression"
            ref="textField"
            v-model="form.text"
            rows="3"
            spellcheck="false"
            autocomplete="off"
            :placeholder="style.example ? `e.g. ${style.example}` : 'e.g. | A7 | D7 | A7 | E7 |'"
            aria-describedby="jamProgressionHelp jamProgressionStatus"
            :aria-invalid="problems.length > 0"
            @input="trackCaret"
            @click="trackCaret"
            @keyup="trackCaret"
          ></textarea>
          <div v-if="suggestions.length > 0" id="jamSuggestions" class="jam__suggestions" role="group"
            aria-label="Suggested chords">
            <button v-for="name in suggestions" :key="name" type="button" class="jam__chord jam__chord--small"
              @mousedown.prevent @click="complete(name)">{{ name }}</button>
          </div>
          <p id="jamProgressionStatus" class="jam__status" :class="{ 'jam__status--error': problems.length > 0 }"
            aria-live="polite">{{ statusLine }}</p>
          <span id="jamProgressionHelp" class="jam__hint">
            One chord a bar, or <code>| Am F | C G |</code>; <code>%</code> repeats a bar, <code>(Am F) x2</code> a group.
          </span>
        </div>

        <div class="jam__actions">
          <button id="jamRemoveLast" type="button" class="modal-secondary-button" :disabled="form.text.trim() === ''"
            @click="form.text = removeLastChord(form.text)">Remove last</button>
          <button id="jamClear" type="button" class="modal-secondary-button" :disabled="form.text.trim() === ''"
            @click="form.text = ''">Clear</button>
          <button id="jamUseSongChords" type="button" class="modal-secondary-button" :disabled="!song.chords"
            :title="song.chords ? 'Take the chord names written in this song' : 'This song has no chord names'"
            @click="useSongChords">From this song</button>
          <button v-if="style.twelveBar" id="jamTwelveBar" type="button" class="modal-secondary-button"
            @click="form.text = twelveBarBlues(form.keyTonic)">12-bar blues in {{ NOTE_NAMES[form.keyTonic] }}</button>
        </div>
      </section>

      <section class="jam__band" aria-labelledby="jamBandHeading">
        <h3 id="jamBandHeading" class="jam__heading">Band</h3>
        <div class="modal-field modal-field-compact">
          <label for="jamStyle">Style</label>
          <select id="jamStyle" v-model="form.style" aria-describedby="jamStyleDescription">
            <option v-for="one in JAM_STYLES" :key="one.id" :value="one.id">{{ one.label }}</option>
          </select>
          <span id="jamStyleDescription" class="jam__hint">{{ style.description }}</span>
        </div>

        <div class="jam__settings">
          <div class="modal-field modal-field-compact">
            <label for="jamBarsPerChord">Bars per chord</label>
            <select id="jamBarsPerChord" v-model.number="form.barsPerChord">
              <option :value="1">1</option>
              <option :value="2">2</option>
              <option :value="4">4</option>
            </select>
          </div>
          <div class="modal-field modal-field-compact">
            <label for="jamMeter">Time signature</label>
            <select id="jamMeter" v-model="form.meter" :disabled="adding">
              <option v-for="one in meters" :key="one" :value="one">{{ one }}</option>
            </select>
          </div>
          <div class="modal-field modal-field-compact">
            <label for="jamTempo">Tempo (BPM)</label>
            <input id="jamTempo" v-model.number="form.tempo" type="number" min="40" max="240" step="1"
              :disabled="adding" />
          </div>
        </div>

        <div class="jam__choices">
          <fieldset class="jam__group">
            <legend class="jam__legend">Instruments</legend>
            <div v-for="part in JAM_PARTS" :key="part" class="modal-checkbox-row">
              <input :id="`jamPart-${part}`" v-model="form.parts[part]" type="checkbox" />
              <label :for="`jamPart-${part}`">{{ partLabel(part) }}</label>
            </div>
          </fieldset>

          <fieldset class="jam__group">
            <legend class="jam__legend">Where</legend>
            <div class="modal-checkbox-row">
              <input id="jamTargetNew" v-model="form.target" type="radio" value="new" name="jamTarget" />
              <label for="jamTargetNew">New song</label>
            </div>
            <div class="modal-checkbox-row">
              <input id="jamTargetAdd" v-model="form.target" type="radio" value="add" name="jamTarget"
                :disabled="!song.hasNotes" />
              <label for="jamTargetAdd">Add to this song</label>
            </div>
          </fieldset>
        </div>
      </section>

      <div class="jam__footer">
        <p v-if="status.error" id="jamError" class="jam__status jam__status--error" role="alert">{{ status.error }}</p>
        <div class="modal-submit-row jam__submit">
          <button id="jamCreate" type="button" class="modal-secondary-button" :disabled="!canCreate"
            @click="handler.create(false)">Create</button>
          <button id="jamCreatePlay" type="button" class="modal-primary-button" :disabled="!canCreate"
            @click="handler.create(true)">{{ status.busy ? 'Creating…' : 'Create and play' }}</button>
        </div>
      </div>
    </div>
  </BaseModal>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import BaseModal from './BaseModal.vue'
import { DIALOGS } from '../services/dialogs/dialogs'
import { getDialogHandler } from '../services/dialogs/dialogHandlers'
import type { JamModalHandler } from '../services/dialogs/jamModalHandler'
import { NOTE_NAMES, parseProgression, twelveBarBlues } from '../services/jam/chordProgression'
import {
  appendChord,
  chordCompletions,
  chordTokenAt,
  completeChordAt,
  guessKey,
  keyChords,
  keyName,
  removeLastChord,
} from '../services/jam/chordPalette'
import { JAM_PARTS, jamProblems, type JamPart } from '../services/jam/jamGenerator'
import { JAM_STYLES, jamStyle, styleMeters } from '../services/jam/jamStyles'
import { nextChordSuggestions } from '../utils/musicTheory'

const handler = getDialogHandler<JamModalHandler>(DIALOGS.JAM.id)
const { form, song, status } = handler

const style = computed(() => jamStyle(form.style))
const adding = computed(() => form.target === 'add')
const meters = computed(() => styleMeters(style.value))
/** The time signature the jam will be in: the song's when adding to it. */
const meter = computed(() => (adding.value ? song.meter : form.meter))

// A new style brings its tempo, time signature and keys default.
watch(
  () => form.style,
  () => {
    form.tempo = style.value.tempo
    if (!meters.value.includes(form.meter)) form.meter = meters.value[0]
    form.parts.keys = style.value.keys.on
  },
)

const key = computed(() => ({ tonic: form.keyTonic, minor: form.keyMinor }))
const keyLabel = computed(() => keyName(key.value))
const palette = computed(() => keyChords(key.value, { blues: style.value.twelveBar === true || form.style === 'shuffle' }))

// Suggestions complete the chord name the caret is in.
const textField = ref<HTMLTextAreaElement | null>(null)
const caret = ref(0)
function trackCaret() {
  caret.value = textField.value?.selectionStart ?? form.text.length
}
const suggestions = computed(() => {
  const token = chordTokenAt(form.text, Math.min(caret.value, form.text.length))
  if (token == null) return []
  const names = chordCompletions(token.text, key.value)
  // Nothing to offer once the typed name is the only match.
  return names.length === 1 && names[0] === token.text ? [] : names
})

async function placeCaret(position: number) {
  caret.value = position
  await nextTick()
  const field = textField.value
  if (field == null) return
  field.focus()
  field.setSelectionRange(position, position)
}

function addChord(name: string) {
  const next = appendChord(form.text, name)
  form.text = next.text
  caret.value = next.caret
}

function complete(name: string) {
  const next = completeChordAt(form.text, caret.value, name)
  form.text = next.text
  void placeCaret(next.caret)
}

function useSongChords() {
  form.text = song.chords
  const guessed = guessKey(parseProgression(song.chords).bars)
  if (guessed != null) {
    form.keyTonic = guessed.tonic
    form.keyMinor = guessed.minor
  }
}

const parsed = computed(() => parseProgression(form.text, form.barsPerChord))

// Common next chords after the last one typed (Big win 44).
const lastChord = computed(() => parsed.value.bars.at(-1)?.at(-1) ?? null)
const nextChords = computed(() => nextChordSuggestions(lastChord.value, key.value, 5))
const nextLabel = computed(() => (lastChord.value ? `After ${lastChord.value.name}` : 'To start'))
const problems = computed(() => {
  const list = parsed.value.errors.map((error) => error.message)
  const current = meter.value
  if (adding.value && current == null) {
    list.push("This song changes time signature or uses one the styles don't play: create a new song.")
  } else if (current != null && !meters.value.includes(current)) {
    list.push(`${style.value.label} plays ${meters.value.join(' and ')}; this song is in ${current}.`)
  } else if (current != null) {
    list.push(...jamProblems(parsed.value.bars, current))
  }
  if (!JAM_PARTS.some((part) => form.parts[part])) list.push('Choose at least one instrument.')
  if (!adding.value && !(form.tempo >= 40 && form.tempo <= 240)) list.push('Tempo: 40 to 240 BPM.')
  return list
})

const statusLine = computed(() => {
  if (problems.value.length > 0) return problems.value[0]
  const bars = parsed.value.bars
  if (bars.length === 0) return 'Click chords above or type them.'
  const chords = new Set(bars.flatMap((bar) => bar.map((chord) => chord.name)))
  const length = `${bars.length} ${bars.length === 1 ? 'bar' : 'bars'}, ${chords.size} ${chords.size === 1 ? 'chord' : 'chords'}`
  return adding.value ? `${length}, in the song's ${meter.value} and tempo` : `${length} in ${meter.value}, then an ending bar`
})

const canCreate = computed(() => !status.busy && parsed.value.bars.length > 0 && problems.value.length === 0)

function partLabel(part: JamPart): string {
  if (part === 'guitar') return `${style.value.guitar.name}`
  if (part === 'keys') return `${style.value.keys.name}`
  return part === 'bass' ? 'Bass' : 'Drums'
}
</script>

<style scoped>
.jam {
  display: grid;
  grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr);
  gap: 14px 20px;
  width: min(620px, calc(100vw - 66px));
}

.jam__chords,
.jam__band {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}

.jam__heading {
  margin: 0;
  color: var(--color-text-muted);
  font-size: 12px;
  font-weight: 600;
}

.jam__key {
  display: flex;
  align-items: center;
  gap: 6px;
}

.jam__key label {
  margin: 0 4px 0 0;
}

.jam .jam__key select {
  /* Like the selects placed straight into a .modal-field. */
  width: auto;
  min-width: 64px;
  height: var(--control-height);
  padding-left: var(--control-padding-x);
  border: 1px solid var(--color-border);
  border-radius: 10px;
  background-color: var(--color-field);
  color: inherit;
  font-size: 13px;
}

.jam__palette,
.jam__suggestions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
}

.jam__chord {
  display: inline-flex;
  flex-direction: column;
  align-items: center;
  min-width: 40px;
  padding: 3px 6px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-surface-raised);
  color: var(--color-text);
  cursor: pointer;
  line-height: 1.2;
}

.jam__chord:hover {
  border-color: var(--color-accent);
  background: var(--color-hover);
}

.jam__chord:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 1px;
}

.jam__chord-name {
  font-weight: 600;
  font-size: 13px;
}

.jam__chord-degree {
  color: var(--color-text-muted);
  font-size: 10px;
}

.jam__chord--small {
  flex-direction: row;
  min-width: 0;
  padding: 2px 7px;
  font-size: 12px;
}

.jam__field {
  gap: 4px;
}

.jam textarea {
  min-height: 56px;
  resize: vertical;
  font-family: ui-monospace, monospace;
}

.jam__hint {
  color: var(--color-text-muted);
  font-size: 12px;
  line-height: 1.4;
}

.jam__hint code {
  font-size: 12px;
}

.jam__status {
  margin: 0;
  color: var(--color-text-muted);
  font-size: 12px;
}

.jam__status--error {
  color: var(--color-danger);
}

.jam__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.jam__actions .modal-secondary-button {
  padding-inline: 8px;
}

.jam select {
  width: 100%;
  min-width: 0;
}

.jam__settings {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}

.jam__choices {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}

.jam__group {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;
}

.jam__legend {
  margin-bottom: 4px;
  padding: 0;
  color: var(--color-text-muted);
  font-size: 12px;
  font-weight: 600;
}

/* The buttons stay in view while the body scrolls. */
.jam__footer {
  grid-column: 1 / -1;
  position: sticky;
  bottom: -16px;
  margin-bottom: -16px;
  padding-bottom: 16px;
  background: var(--color-surface);
}

.jam__submit {
  gap: 8px;
}

@media (max-width: 899px) {
  .jam {
    grid-template-columns: minmax(0, 1fr);
    width: auto;
  }
}
</style>

<style>
/* Wider than the shared dialog maximum (420 px): chords on the left, the band on the right. */
@media (min-width: 900px) {
  #jamModal.modal {
    max-width: min(660px, calc(100vw - 32px));
  }
}
</style>
