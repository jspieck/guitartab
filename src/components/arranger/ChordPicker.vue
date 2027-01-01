<template>
  <div class="chord-picker">
    <div class="chord-picker__head">
      <strong>{{ current ? shown(current.name) : 'New chord' }}</strong>
      <span class="chord-picker__where">{{ whereText }}</span>
      <span class="chord-picker__spacer"></span>
      <button v-if="current && current.name !== NO_CHORD" id="chordHear" type="button" class="chord-picker__tool" @click="hearChord(current!.name)">
        <AppIcon name="speaker" />Hear
      </button>
      <button v-if="current" id="chordDelete" type="button" class="chord-picker__tool" @click="remove"><AppIcon name="trash" />Delete</button>
    </div>

    <form class="chord-picker__type" @submit.prevent="submit">
      <input id="chordName" v-model="typed" type="text" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="16"
        placeholder="Am7, F#, C/E …" aria-label="Chord name" :aria-invalid="wrong" :aria-describedby="wrong ? 'chordNameError' : undefined" />
      <button type="submit" class="seq-popover__button seq-popover__button--primary" :disabled="typed.trim() === ''">Set</button>
    </form>
    <p v-if="wrong" id="chordNameError" class="chord-picker__error" role="alert">“{{ typed.trim() }}” isn’t a chord name this app knows.</p>
    <ChipRow v-if="completions.length > 0" label="Starts like that" :chords="completions" @choose="choose" />

    <template v-else>
      <fieldset v-if="!fixed && current == null && beats > 1" class="chord-picker__group">
        <legend>On beat</legend>
        <button v-for="beat in beats" :key="beat" type="button" class="chord-chip" :aria-pressed="beat === startBeat" @click="emit('at', barStart + (beat - 1) * beatTicks)">{{ beat }}</button>
      </fieldset>
      <fieldset v-if="current" class="chord-picker__group">
        <legend>Length: {{ lengthText }}</legend>
        <button type="button" class="chord-chip" aria-label="One beat shorter" :disabled="length <= beatTicks" @click="setLength(length - beatTicks)">−</button>
        <button type="button" class="chord-chip" aria-label="One beat longer" @click="setLength(length + beatTicks)">+</button>
        <button v-for="count in [1, 2, 4]" :key="count" type="button" class="chord-chip" :aria-pressed="length === count * barTicks" @click="setLength(count * barTicks)">
          {{ count === 1 ? '1 bar' : `${count} bars` }}
        </button>
      </fieldset>
      <ChipRow :label="`In ${keyLabel}`" :chords="keyPalette" :current="current?.name" @choose="choose" />
      <ChipRow :label="previous ? `Often after ${previous.name}` : 'To start with'" :chords="next" :current="current?.name" @choose="choose" />
      <template v-if="parsed">
        <ChipRow v-for="mood in moods" :key="mood.id" :label="`${mood.label} than ${parsed.name}`" :chords="mood.chords" @choose="choose" />
      </template>
      <button v-if="current?.name !== NO_CHORD" id="chordNone" type="button" class="chord-picker__tool chord-picker__none" @click="write(NO_CHORD)">No chord here (N.C.)</button>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue'
import { songState } from '../../stores/songState'
import type { EditCommand } from '../../services/editor/editCommands'
import { deleteChord, hearChord, setChordEnd, writeChord } from '../../services/arranger/chordLineCommands'
import { keyAt } from '../../services/harmonyContext'
import { chordCompletions, keyChords } from '../../services/jam/chordPalette'
import { barPosition, barStarts, chordLineAt, chordSpans, NO_CHORD } from '../../utils/chordLine'
import { MOODS, substitutions } from '../../utils/chordSubstitutions'
import { keyName, nextChordSuggestions, parseChordName } from '../../utils/musicTheory'
import AppIcon from '../AppIcon.vue'
import ChipRow from './ChipRow.vue'

/**
 * Writes one chord of the chord line: typed, or picked from the key, from what often follows,
 * or as a substitute. Picking plays it; while it stays open the tries are one undo step. Shown
 * in the sequencer's popover and in the Chord line dialog.
 */
const props = defineProps<{
  /** ticks from the song's start */
  at: number
  /** the place is chosen somewhere else (the dialog's beats) */
  fixed?: boolean
}>()
const emit = defineEmits<{ at: [ticks: number]; deleted: [] }>()

const typed = ref('')
const wrong = ref(false)
/** The edit of the last try, taken back when another one follows. */
const tried = shallowRef<EditCommand | null>(null)
/** The chord the substitutes are for: the one there when the picker came here, not the last try. */
const original = ref<string | null>(null)

const spans = computed(() => chordSpans(songState.measureMeta))
const current = computed(() => spans.value.find(({ start }) => start === props.at) ?? null)
const starts = computed(() => barStarts(songState.measureMeta))
const position = computed(() => barPosition(starts.value, props.at))
const meta = computed(() => songState.measureMeta[position.value.bar])
const barStart = computed(() => starts.value[position.value.bar])
const barTicks = computed(() => starts.value[position.value.bar + 1] - barStart.value)
const beatTicks = computed(() => 64 / (meta.value?.denominator ?? 4))
const beats = computed(() => meta.value?.numerator ?? 4)
const startBeat = computed(() => position.value.tick / beatTicks.value + 1)

watch(
  () => props.at,
  () => {
    typed.value = ''
    tried.value = null
    original.value = current.value?.name ?? null
  },
  { immediate: true },
)
watch(typed, () => (wrong.value = false))

const shown = (name: string) => (name === NO_CHORD ? 'No chord' : name)
const number = (value: number) => String(Math.round(value * 100) / 100)

const whereText = computed(() =>
  Number.isInteger(startBeat.value) && startBeat.value > 1
    ? `bar ${position.value.bar + 1}, beat ${startBeat.value}`
    : `bar ${position.value.bar + 1}`,
)
const length = computed(() => (current.value ? current.value.end - current.value.start : 0))
const lengthText = computed(() => {
  if (current.value == null) return ''
  const count = length.value / beatTicks.value
  return count === 1 ? '1 beat' : `${number(count)} beats`
})

const key = computed(() => {
  void meta.value?.keySignature
  void meta.value?.keyMinor
  return keyAt(position.value.bar)
})
const keyLabel = computed(() => keyName(key.value))
const keyPalette = computed(() => {
  const { diatonic, extra } = keyChords(key.value)
  return [...diatonic, ...extra].map(({ name, degree }) => ({ name, note: degree }))
})
const previous = computed(() => {
  const before = chordLineAt(songState.measureMeta, position.value.bar, position.value.tick, true)
  return before ? parseChordName(before.name) : null
})
const next = computed(() =>
  nextChordSuggestions(previous.value, key.value, 6).map(({ name, degree }) => ({ name, note: degree })),
)
const parsed = computed(() => (original.value ? parseChordName(original.value) : null))
const moods = computed(() =>
  MOODS.map(({ id, label }) => ({
    id,
    label,
    chords: substitutions(parsed.value!, id, key.value).map(({ name, reason }) => ({ name, title: reason })),
  })),
)
const completions = computed(() => {
  const text = typed.value.trim()
  return text === '' ? [] : chordCompletions(text, key.value, 10).map((name) => ({ name }))
})

function write(name: string): void {
  tried.value = writeChord(props.at, name, { instead: tried.value }) ?? tried.value
}

function choose(name: string): void {
  write(name)
  typed.value = ''
  hearChord(name)
}

function submit(): void {
  const text = typed.value.trim()
  if (/^n\.?c\.?$/i.test(text)) {
    write(NO_CHORD)
    typed.value = ''
    return
  }
  const chord = parseChordName(text)
  if (chord) choose(chord.name)
  else wrong.value = true
}

function setLength(ticks: number): void {
  setChordEnd(props.at, props.at + ticks)
  tried.value = null
}

function remove(): void {
  deleteChord(props.at)
  emit('deleted')
}
</script>

<style>
/* Shared with ChipRow.vue and the Chord line dialog. */
.chord-picker {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 8px;
  font-size: var(--text-md);
}

.chord-picker__head {
  display: flex;
  align-items: center;
  gap: 8px;
}

.chord-picker__head strong {
  font-size: var(--text-lg);
}

.chord-picker__where {
  color: var(--color-text-muted);
  font-size: var(--text-sm);
}

.chord-picker__spacer {
  flex: 1;
}

.chord-picker__tool {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-height: 28px;
  padding: 0 8px;
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius-sm);
  background: var(--color-surface-raised);
  color: var(--color-text);
  font: inherit;
  font-size: var(--text-sm);
  cursor: pointer;
}

.chord-picker__tool svg {
  width: 14px;
  height: 14px;
}

.chord-picker__none {
  align-self: flex-start;
}

.chord-picker__type {
  display: flex;
  gap: 8px;
}

.chord-picker__type input {
  box-sizing: border-box;
  flex: 1;
  min-width: 0;
  height: 32px;
  padding: 0 8px;
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius-sm);
  background: var(--color-field);
  color: var(--color-text);
  font: inherit;
}

.chord-picker__error {
  margin: 0;
  color: var(--color-danger);
  font-size: var(--text-sm);
}

.chord-picker__group {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;
}

.chord-picker__group legend {
  float: left;
  width: 100%;
  margin-bottom: 4px;
  padding: 0;
  color: var(--color-text-muted);
  font-size: var(--text-sm);
}

.chord-chip {
  display: inline-flex;
  align-items: baseline;
  gap: 5px;
  min-width: 30px;
  min-height: 28px;
  padding: 3px 8px;
  justify-content: center;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
  background: var(--color-surface-raised);
  color: var(--color-text);
  font: inherit;
  cursor: pointer;
}

.chord-chip small {
  color: var(--color-text-muted);
  font-size: 11px;
}

.chord-chip:hover:not(:disabled),
.chord-picker__tool:hover {
  background: var(--color-hover);
}

.chord-chip:disabled {
  color: var(--color-text-faint);
  cursor: default;
}

.chord-chip[aria-pressed='true'],
.chord-chip[aria-pressed='true'] small {
  border-color: var(--color-accent);
  background: var(--color-accent-soft);
  color: var(--color-on-accent-soft);
}

.chord-chip:focus-visible,
.chord-picker__tool:focus-visible,
.chord-picker__type input:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 1px;
}
</style>
