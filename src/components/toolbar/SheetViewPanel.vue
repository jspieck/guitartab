<template>
  <!-- The score's tracks, order and spacing (ViewSwitcher's popover); on phones also what the
       desktop toolbar has as buttons and menus: layout, notation, song sheet, tab display. -->
  <div class="sheet-view">
    <!-- The toolbar's Track | Score switch, for phones, which have no toolbar. -->
    <section v-if="layoutSwitch" class="sheet-view__section" aria-labelledby="sheetViewLayoutHeading">
      <h3 id="sheetViewLayoutHeading" class="sheet-view__heading">Layout</h3>
      <div class="sheet-view__segmented" role="radiogroup" aria-labelledby="sheetViewLayoutHeading">
        <button
          v-for="option in LAYOUT_OPTIONS"
          :id="`sheetLayout-${option.id}`"
          :key="option.id"
          type="button"
          role="radio"
          :class="{ 'is-selected': scoreViewShown() === option.score }"
          :aria-checked="scoreViewShown() === option.score"
          :disabled="option.score && songState.tracks.length < 2"
          @click="setScoreView(option.score)"
        >
          {{ option.label }}
        </button>
      </div>
    </section>

    <template v-if="layoutSwitch">
    <section class="sheet-view__section" aria-labelledby="sheetViewNotationHeading">
      <h3 id="sheetViewNotationHeading" class="sheet-view__heading">Notation</h3>
      <div class="sheet-view__choices" role="radiogroup" aria-labelledby="sheetViewNotationHeading">
        <button
          v-for="option in NOTATION_OPTIONS"
          :id="`notationMode-${option.mode}`"
          :key="option.mode"
          type="button"
          role="radio"
          class="sheet-view__choice"
          :class="{ 'is-selected': mode === option.mode }"
          :aria-checked="mode === option.mode"
          :disabled="!available(option.mode)"
          @click="void setNotationMode(option.mode)"
        >
          <span class="sheet-view__preview" aria-hidden="true">
            <span v-if="option.mode === 'both'" class="sheet-view__staff" />
            <span class="sheet-view__tab">TAB</span>
          </span>
          {{ option.label }}
        </button>
      </div>
      <p v-if="scoreViewShown()" class="sheet-view__note">Standard notation shows in the Track view.</p>
    </section>

    <section class="sheet-view__section" aria-labelledby="sheetViewSongSheetHeading">
      <h3 id="sheetViewSongSheetHeading" class="sheet-view__heading">Song sheet</h3>
      <div class="sheet-view__presets">
        <button id="sheetViewSongSheet" type="button" class="sheet-view__chip" @click="openDialog(DIALOGS.SONG_SHEET, { mode: 'sheet' })">
          Chords and lyrics…
        </button>
        <button id="sheetViewPasteSheet" type="button" class="sheet-view__chip" @click="openDialog(DIALOGS.SONG_SHEET, { mode: 'paste' })">
          Paste a chord sheet…
        </button>
      </div>
    </section>

    <section class="sheet-view__section" aria-labelledby="sheetViewTabHeading">
      <h3 id="sheetViewTabHeading" class="sheet-view__heading">Tab display</h3>
      <label v-for="action in tabOptions" :key="action.id" class="sheet-view__option">
        <input
          :id="`viewOption-${action.id}`"
          type="checkbox"
          :checked="action.pressed?.() === true"
          @change="action.run()"
        />
        {{ action.label }}
      </label>
    </section>
    </template>

    <section v-if="songState.tracks.length > 1" class="sheet-view__section" aria-labelledby="sheetViewTracksHeading">
      <div class="sheet-view__row">
        <h3 id="sheetViewTracksHeading" class="sheet-view__heading">Score tracks</h3>
        <button
          v-if="scoreViewState.order != null"
          id="scoreOrderReset"
          type="button"
          class="sheet-view__link"
          @click="resetScoreOrder"
        >
          Song order
        </button>
      </div>
      <p v-if="!scoreViewShown()" class="sheet-view__note">Choosing tracks opens the Score view.</p>
      <ul class="sheet-view__tracks">
        <li v-for="(trackId, index) in order" :key="trackId" class="sheet-view__track">
          <label class="sheet-view__track-label">
            <input
              :id="`scoreTrack-${trackId}`"
              type="checkbox"
              :checked="shown(trackId)"
              :disabled="trackId === songState.currentTrackId"
              @change="toggleScoreTrack(trackId)"
            />
            <span class="sheet-view__track-name">{{ trackName(trackId) }}</span>
            <span v-if="trackId === songState.currentTrackId" class="sheet-view__badge">editing</span>
          </label>
          <button
            type="button"
            class="sheet-view__move"
            :disabled="index === 0"
            :aria-label="`Move ${trackName(trackId)} up`"
            @click="moveScoreTrack(trackId, -1)"
          >
            <AppIcon name="chevron-up" :size="14" />
          </button>
          <button
            type="button"
            class="sheet-view__move"
            :disabled="index === order.length - 1"
            :aria-label="`Move ${trackName(trackId)} down`"
            @click="moveScoreTrack(trackId, 1)"
          >
            <AppIcon name="chevron-down" :size="14" />
          </button>
        </li>
      </ul>
      <div class="sheet-view__presets" role="group" aria-label="Quick choices">
        <button
          v-for="preset in presets"
          :id="`scorePreset-${preset.id}`"
          :key="preset.id"
          type="button"
          class="sheet-view__chip"
          :class="{ 'is-selected': presetActive(preset.id) }"
          @click="applyScorePreset(preset.id)"
        >
          {{ preset.label }}
        </button>
      </div>
    </section>

    <section v-if="songState.tracks.length > 1" class="sheet-view__section" aria-labelledby="sheetViewSpacingHeading">
      <h3 id="sheetViewSpacingHeading" class="sheet-view__heading">Score spacing</h3>
      <div class="sheet-view__segmented" role="radiogroup" aria-labelledby="sheetViewSpacingHeading">
        <button
          v-for="option in SPACING_OPTIONS"
          :id="`scoreSpacing-${option.id}`"
          :key="option.id"
          type="button"
          role="radio"
          :class="{ 'is-selected': Settings.scoreSpacing === option.id }"
          :aria-checked="Settings.scoreSpacing === option.id"
          @click="setScoreSpacing(option.id)"
        >
          {{ option.label }}
        </button>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { DIALOGS, openDialog } from '../../services/dialogs/dialogs'
import Settings, { type ScoreSpacing } from '../../stores/settingsState'
import { songState } from '../../stores/songState'
import { scoreViewState } from '../../stores/scoreViewState'
import { isTrackInScore, scoreViewShown, setScoreView, toggleScoreTrack } from '../../services/editor/scoreViewCommands'
import {
  applyScorePreset,
  moveScoreTrack,
  notationMode,
  notationModeAvailable,
  resetScoreOrder,
  scorePresetTracks,
  scoreTrackOrder,
  setNotationMode,
  setScoreSpacing,
  type NotationMode,
  type ScorePreset,
} from '../../services/editor/sheetViewCommands'
import { toolbarAction } from '../../services/editor/toolbarActions'
import AppIcon from '../AppIcon.vue'

withDefaults(defineProps<{ layoutSwitch?: boolean }>(), { layoutSwitch: false })

const LAYOUT_OPTIONS = [
  { id: 'track', label: 'This track', score: false },
  { id: 'score', label: 'Score: all tracks', score: true },
]

/** How the tab itself is drawn (view only, saved as settings). */
const tabOptions = ['tiedParenthesesToggle', 'rhythmStemsToggle', 'multiRestToggle'].map(toolbarAction)

const NOTATION_OPTIONS: Array<{ mode: NotationMode; label: string }> = [
  { mode: 'tab', label: 'Tab' },
  { mode: 'both', label: 'Tab + standard' },
]
const SPACING_OPTIONS: Array<{ id: ScoreSpacing; label: string }> = [
  { id: 'compact', label: 'Compact' },
  { id: 'normal', label: 'Normal' },
  { id: 'roomy', label: 'Roomy' },
]

const mode = computed(() => notationMode())
const available = (option: NotationMode) => notationModeAvailable(option)

const order = computed(() => {
  // re-read when tracks come and go
  void songState.tracks.length
  return scoreTrackOrder()
})

/** Shown in the score (with the Score view off: what it would show). */
function shown(trackId: number): boolean {
  return isTrackInScore(trackId)
}

function trackName(trackId: number): string {
  return songState.tracks[trackId]?.name || `Track ${trackId + 1}`
}

/** "No drums" and "Drums only" only when the song has both kinds of track. */
const presets = computed(() => {
  void songState.tracks.length
  const drums = scorePresetTracks('drumsOnly').length
  const mixed = drums > 0 && drums < songState.tracks.length
  const all: Array<{ id: ScorePreset; label: string }> = [{ id: 'all', label: 'All tracks' }]
  if (mixed) all.push({ id: 'noDrums', label: 'No drums' }, { id: 'drumsOnly', label: 'Drums only' })
  return all
})

function presetActive(preset: ScorePreset): boolean {
  if (!scoreViewShown()) return false
  const wanted = new Set([...scorePresetTracks(preset), songState.currentTrackId])
  return songState.tracks.every((_, trackId) => wanted.has(trackId) === isTrackInScore(trackId))
}
</script>

<style scoped>
.sheet-view {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.sheet-view__section {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.sheet-view__row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
}

.sheet-view__heading {
  margin: 0;
  color: var(--color-text-muted);
  font-size: var(--text-sm);
  font-weight: 600;
}

.sheet-view__note {
  margin: 0;
  color: var(--color-text-muted);
  font-size: var(--text-sm);
}

/* Notation: two cards with a tiny picture of the staves */
.sheet-view__choices {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px;
}

.sheet-view__choice {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  padding: 8px 6px 6px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-surface);
  color: var(--color-text-secondary);
  font: inherit;
  font-size: var(--text-sm);
  cursor: pointer;
}

.sheet-view__choice:hover:not(:disabled) {
  border-color: var(--color-border-strong);
}

.sheet-view__choice.is-selected {
  border-color: var(--color-accent);
  background: var(--color-accent-soft);
  color: var(--color-on-accent-soft);
}

.sheet-view__choice:disabled {
  opacity: 0.45;
  cursor: default;
}

.sheet-view__preview {
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 4px;
  width: 64px;
  height: 34px;
}

/* five lines for the standard staff, a lettered six-line tab under it */
.sheet-view__staff,
.sheet-view__tab {
  display: block;
  background: repeating-linear-gradient(to bottom, currentColor 0 1px, transparent 1px 3px);
  opacity: 0.55;
}

.sheet-view__staff {
  height: 13px;
}

.sheet-view__tab {
  height: 16px;
  color: inherit;
  font-size: 0;
}

/* Tab display */
.sheet-view__option {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 26px;
  cursor: pointer;
}

/* Score tracks */
.sheet-view__tracks {
  display: flex;
  flex-direction: column;
  margin: 0;
  padding: 0;
  list-style: none;
}

.sheet-view__track {
  display: flex;
  align-items: center;
  gap: 2px;
  min-height: 30px;
  padding: 0 2px 0 4px;
  border-radius: 6px;
}

.sheet-view__track:hover {
  background: var(--color-hover);
}

.sheet-view__track-label {
  display: flex;
  flex: 1;
  align-items: center;
  gap: 8px;
  min-width: 0;
  cursor: pointer;
}

.sheet-view__track-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sheet-view__badge {
  flex: none;
  padding: 0 6px;
  border-radius: 999px;
  background: var(--color-accent-soft);
  color: var(--color-on-accent-soft);
  font-size: var(--text-xs);
}

.sheet-view__move {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  padding: 0;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--color-text-secondary);
  cursor: pointer;
}

.sheet-view__move:hover:not(:disabled) {
  background: var(--color-surface-raised);
}

.sheet-view__move:disabled {
  opacity: 0.3;
  cursor: default;
}

.sheet-view__presets {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.sheet-view__chip,
.sheet-view__link {
  font: inherit;
  font-size: var(--text-sm);
  cursor: pointer;
}

.sheet-view__chip {
  height: 26px;
  padding: 0 10px;
  border: 1px solid var(--color-border);
  border-radius: 999px;
  background: var(--color-surface);
  color: var(--color-text-secondary);
}

.sheet-view__chip:hover {
  border-color: var(--color-border-strong);
}

.sheet-view__chip.is-selected {
  border-color: var(--color-accent);
  color: var(--color-on-accent-soft);
  background: var(--color-accent-soft);
}

.sheet-view__link {
  padding: 0;
  border: 0;
  background: none;
  color: var(--color-accent);
}

/* Spacing */
.sheet-view__segmented {
  display: flex;
  gap: 2px;
  padding: 3px;
  border-radius: 9px;
  background: var(--color-surface-raised);
}

.sheet-view__segmented button {
  flex: 1;
  height: 26px;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: var(--color-text-muted);
  font: inherit;
  font-size: var(--text-sm);
  cursor: pointer;
}

.sheet-view__segmented button.is-selected {
  background: var(--color-surface);
  color: var(--color-text);
  box-shadow: var(--shadow-sm);
}

.sheet-view__segmented button:disabled {
  opacity: 0.5;
}

/* Phones: rows and buttons a finger can hit */
.layout-compact .sheet-view__option,
.layout-compact .sheet-view__track,
.layout-compact .sheet-view__segmented button,
.layout-compact .sheet-view__chip {
  min-height: 44px;
}

.layout-compact .sheet-view__move {
  width: 44px;
  height: 44px;
}

.sheet-view button:focus-visible,
.sheet-view input:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 1px;
}
</style>
