<template>
  <BaseModal :modal-id="DIALOGS.ADD_CHORD.id">
    <template #title>Chord</template>
    <div class="modal-stack chord-modal">
      <div class="modal-section chord-diagram-section">
        <div class="chord-diagram-header">
          <label class="modal-field-label" for="chordDisplay">Diagram</label>
          <span class="chord-diagram-caption">Click strings to place notes</span>
        </div>
        <div class="chord-diagram-surface modal-surface-block">
          <svg id="chordDisplay" ref="chordDisplayRef" @click="handleChordClick">
            <rect :x="handler.paddingLeft" :y="handler.paddingRight" :width="handler.width" :height="handler.height"
              stroke-width="1" />
            <path :d="`M${handler.paddingLeft} ${handler.paddingRight}V${handler.height + handler.paddingRight}`"
              style="stroke: var(--tab-primary); fill: none" stroke-width="3" />
            <path v-for="i in handler.horizontalSteps" :key="`fret-${i}`"
              :d="`M${(handler.width / handler.horizontalSteps) * i + handler.paddingLeft} ${handler.paddingRight}L${(handler.width / handler.horizontalSteps) * i + handler.paddingLeft} ${handler.height + handler.paddingRight}`"
              stroke-width="1" fill="none" class="gridLine" />
            <path v-for="i in handler.numStrings" :key="`string-${i}`"
              :d="`M${handler.paddingLeft} ${handler.getStringY(i - 1)}L${handler.width + handler.paddingLeft} ${handler.getStringY(i - 1)}`"
              stroke-width="1" fill="none" class="strongGridLine" pointer-events="none" />
            <text v-for="(note, i) in stringNotes" :key="`label-${i}`" :x="0"
              :y="handler.getStringY(handler.numStrings - i - 1) + 3" font-family="Source Sans Pro" font-size="12px">{{ note
              }}</text>

            <template v-for="(note, index) in handler.getModalState().chordProperties.currentNotes" :key="`note-${index}`">
              <path v-if="note === -1"
                :d="`M13 ${handler.getStringY(handler.numStrings - index - 1) - 3}L19 ${handler.getStringY(handler.numStrings - index - 1) + 3}M13 ${handler.getStringY(handler.numStrings - index - 1) + 3}L19 ${handler.getStringY(handler.numStrings - index - 1) - 3}`"
                style="stroke: var(--tab-primary); fill: none" stroke-width="1" class="chordCross" />

              <g v-else-if="note !== 0">
                <circle :cx="handler.getFretX(note)" :cy="handler.getStringY(handler.numStrings - index - 1)" r="9"
                  style="fill: var(--editor-point); stroke: none" />
                <text v-if="handler.getModalState().chordProperties.fingers[index]" :x="handler.getFretX(note) - 3"
                  :y="handler.getStringY(handler.numStrings - index - 1) + 4" style="fill: var(--editor-on-point)" font-family="Source Sans Pro"
                  font-size="13px">
                  {{ handler.getModalState().chordProperties.fingers[index] }}
                </text>
              </g>

              <circle v-else cx="16" :cy="handler.getStringY(handler.numStrings - index - 1)" r="4" style="stroke: var(--tab-primary); fill: var(--editor-bg)"
                stroke-width="1" />
            </template>

            <template v-if="handler.getModalState().chordProperties.capo > 1">
              <text x="46" y="12" font-family="Source Sans Pro" font-size="12px">
                {{ handler.getModalState().chordProperties.capo - 1 }}
              </text>
              <rect x="46" y="15" width="7" :height="handler.height + 2 * handler.stringPadding - 10"
                style="fill: var(--tab-primary); stroke: none" rx="4" ry="4" />
            </template>
          </svg>
        </div>
      </div>
      <div class="modal-section">
        <div class="modal-field-grid two-column chord-field-grid">
          <div class="modal-field">
            <label for="chordRootSelect">Root Note</label>
            <div class="select">
              <select id="chordRootSelect" :value="handler.getChordRoot()"
                @change="(e: Event) => handler.updateChordRoot((e.target as HTMLSelectElement).value)">
                <option v-for="note in chordNotes" :key="note" :value="note">
                  {{ note }}
                </option>
              </select>
            </div>
          </div>
          <div class="modal-field">
            <label for="chordTypeSelect">Chord Type</label>
            <div class="select">
              <select id="chordTypeSelect" :value="handler.getChordType()"
                @change="(e: Event) => handler.updateChordType((e.target as HTMLSelectElement).value)">
                <option value="maj">Major</option>
                <option value="min">Minor</option>
              </select>
            </div>
          </div>
          <div class="modal-field">
            <label for="chordCapoInput">Capo Position</label>
            <input id="chordCapoInput" type="number" :value="handler.getCapo()"
              @input="(e: Event) => handler.updateCapo(parseInt((e.target as HTMLInputElement).value, 10) || 0)" min="0" />
          </div>
          <div class="modal-field">
            <label for="chordNameInput">Chord Name</label>
            <input id="chordNameInput" v-model="handler.getModalState().chordProperties.name" />
          </div>
        </div>
      </div>
      <div v-if="suggestions.length > 0" class="modal-section chord-suggestions" role="group"
        :aria-label="`Common next chords in ${suggestionKey}`">
        <span class="chord-suggestions__label">{{ previousChord ? `After ${previousChord} in ${suggestionKey}` : `To start in ${suggestionKey}` }}</span>
        <div class="chord-suggestions__chips">
          <button v-for="one in suggestions" :key="one.name" type="button" class="chord-suggestions__chip"
            :class="{ 'is-on': handler.getModalState().chordProperties.name === one.name }"
            :title="one.degree ? `${one.degree} in ${suggestionKey}` : undefined" @click="useSuggestion(one.name)">
            {{ one.name }}<span v-if="one.degree" class="chord-suggestions__degree">{{ one.degree }}</span>
          </button>
        </div>
      </div>
      <div class="modal-submit-row">
        <SubmitButton @submitInfo="saveChord" />
      </div>
    </div>
  </BaseModal>
</template>

<script setup lang="ts">
import BaseModal from "./BaseModal.vue";
import { DIALOGS } from "../services/dialogs/dialogs"
import { AddChordModalHandler } from "../services/dialogs/addChordModalHandler";
import { getDialogHandler } from "../services/dialogs/dialogHandlers";
import SubmitButton from "./SubmitButton.vue";
import { ref, watch } from "vue";
import Song from "../stores/song";
import { isDialogOpen } from "../stores/dialogState";
import { chordAtBeat, keyAt } from "../services/harmonyContext";
import { keyName, nextChordSuggestions, parseChordName, type SuggestedChord } from "../utils/musicTheory";

const chordNotes = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'H'];
const stringNotes = ['E', 'A', 'D', 'G', 'H', 'E'];

const handler = getDialogHandler<AddChordModalHandler>(DIALOGS.ADD_CHORD.id);

const handleChordClick = (e: MouseEvent) => {
  handler.handleChordClick(e);
};

const saveChord = () => {
  handler.saveChord();
};

/*
 * Chords that commonly come next (Big win 44): after the chord before this beat, in the bar's
 * key. A click fills in the name and a shape (from the song's chords, else a common one).
 */
const suggestions = ref<SuggestedChord[]>([]);
const suggestionKey = ref("");
const previousChord = ref("");

watch(() => isDialogOpen(DIALOGS.ADD_CHORD.id), (open) => {
  if (!open) return;
  const target = handler.target;
  const key = keyAt(target?.blockId ?? 0);
  const before = target ? chordAtBeat(target.blockId, target.voiceId, target.beatId, true) : null;
  previousChord.value = before?.chord?.name ?? "";
  suggestionKey.value = keyName(key);
  suggestions.value = nextChordSuggestions(before?.chord ?? null, key, 6);
}, { immediate: true });

/** The dialog's root names: sharps, and H for B. */
const DIALOG_ROOTS = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "H"];

async function useSuggestion(name: string) {
  const chord = parseChordName(name);
  if (chord == null) return;
  const state = handler.getModalState();
  const minor = chord.quality === "minor" || chord.quality === "minor7" || chord.quality === "diminished" || chord.quality === "halfDiminished";
  state.chordModalData.chordRoot = DIALOG_ROOTS[chord.root];
  state.chordModalData.chordType = minor ? "min" : "maj";
  const known = Song.chordsMap[handler.target?.trackId ?? Song.currentTrackId]?.get(name);
  let frets: number[];
  if (known && known.frets.length === 6) {
    frets = [...known.frets].reverse().map((fret) => (fret == null || fret < 0 ? -1 : fret));
  } else {
    const { builtInVoicing } = await import("../services/jam/voicings");
    frets = builtInVoicing(chord);
  }
  // The form counts from its base fret (1 = at the nut) and shows five frets.
  const played = frets.filter((fret) => fret > 0);
  const base = played.length === 0 || Math.max(...played) <= 5 ? 1 : Math.min(...played);
  state.chordProperties.capo = base;
  state.chordProperties.currentNotes = frets.map((fret) => (fret > 0 ? fret - (base - 1) : fret));
  state.chordProperties.fingers = frets.map(() => null);
  state.chordProperties.name = name;
}
</script>

<style scoped>
.chord-modal {
  gap: 0.5rem;
}

.chord-diagram-section {
  gap: 0.65rem;
}

.chord-diagram-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
}

.chord-diagram-caption {
  color: var(--color-text-muted);
  font-size: 12px;
  font-weight: 500;
}

.chord-diagram-surface {
  display: flex;
  justify-content: center;
  padding: 0.75rem;
}

.chord-suggestions {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.chord-suggestions__label {
  color: var(--color-text-muted);
  font-size: 12px;
  font-weight: 500;
}

.chord-suggestions__chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.chord-suggestions__chip {
  display: inline-flex;
  align-items: baseline;
  gap: 4px;
  padding: 3px 9px;
  border: 1px solid var(--color-border);
  border-radius: 999px;
  background: var(--color-surface);
  color: var(--color-text);
  font: inherit;
  font-weight: 600;
  cursor: pointer;
}

.chord-suggestions__chip:hover {
  background: var(--color-hover);
}

.chord-suggestions__chip.is-on {
  border-color: var(--color-accent);
  background: var(--color-accent);
  color: var(--color-on-accent);
}

.chord-suggestions__degree {
  font-size: 11px;
  font-weight: 400;
  opacity: 0.75;
}

.chord-field-grid {
  align-items: end;
}

#chordDisplay {
  display: block;
  width: 100%;
  max-width: 220px;
  margin: 0;
}

.chordCross {
  pointer-events: none;
}

circle,
path {
  pointer-events: none;
}
</style>
