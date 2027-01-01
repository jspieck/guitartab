<template>
  <BaseModal :modal-id="DIALOGS.CHORD_LINE.id" resize="xy">
    <template #title>Chord line</template>
    <div class="modal-stack chord-list">
      <p class="chord-list__intro">The song’s chords, whatever the tracks play. The scale on the neck, the bass line, the jam and the chord ideas follow them.</p>
      <div class="chord-list__actions">
        <button id="chordListFill" type="button" class="modal-secondary-button" :disabled="source == null" @click="fillChordLine">{{ source == null ? 'No chord names on the tracks' : `Fill from ${trackName(source)}` }}</button>
        <button id="chordListWrite" type="button" class="modal-secondary-button" :disabled="empty || drums" @click="writeChordsToTrack(songState.currentTrackId)">Write above the tab</button>
      </div>
      <div class="chord-list__bars" role="group" aria-label="Bars">
        <template v-for="section in parts" :key="section.startBlock">
          <h3 v-if="section.name" class="chord-list__section">{{ section.name }}</h3>
          <div class="chord-list__grid">
            <button v-for="bar in section.bars" :key="bar" type="button" class="chord-list__bar" :class="{ 'chord-list__bar--going-on': names(bar) === '' }"
              :aria-pressed="bar === selected" @click="select(bar)">
              <small><span class="chord-list__spoken">Bar </span>{{ bar + 1 }}</small>
              <span v-if="names(bar)">{{ names(bar) }}</span>
              <template v-else><span aria-hidden="true">·</span><span class="chord-list__spoken">the chord goes on</span></template>
            </button>
          </div>
        </template>
      </div>
      <div class="chord-list__beats" role="group" :aria-label="`Beats of bar ${selected + 1}`">
        <button v-for="beat in beats" :key="beat.at" type="button" class="chord-chip" :aria-pressed="beat.at === at" @click="at = beat.at">
          <small>{{ beat.number }}</small>{{ beat.name || '·' }}
        </button>
      </div>
      <ChordPicker :at="at" fixed />
    </div>
  </BaseModal>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import BaseModal from '../BaseModal.vue'
import { songState } from '../../stores/songState'
import { selectionState } from '../../stores/selectionState'
import { renderVersionState } from '../../stores/renderVersionState'
import { isDialogOpen } from '../../stores/dialogState'
import { DIALOGS } from '../../services/dialogs/dialogs'
import { isDrumTrack } from '../../services/drumMixer'
import { fillChordLine, trackWithChordNames, writeChordsToTrack } from '../../services/arranger/chordLineCommands'
import { sectionName, songSections } from '../../services/arranger/songSections'
import { barPosition, barStarts, chordsOfBar, hasChordLine } from '../../utils/chordLine'
import ChordPicker from './ChordPicker.vue'

/**
 * The chord line as a list of bars (Big win 53): the phone's way to it, and on the desktop an
 * overview of a long song's chords.
 */
const at = ref(0)

const starts = computed(() => barStarts(songState.measureMeta))
const selected = computed(() => barPosition(starts.value, at.value).bar)
const empty = computed(() => !hasChordLine(songState.measureMeta))
const drums = computed(() => isDrumTrack(songState.currentTrackId))
const source = computed(() => {
  void renderVersionState.song
  return trackWithChordNames()
})
const trackName = (trackId: number) => songState.tracks[trackId]?.name?.trim() || `Track ${trackId + 1}`

const parts = computed(() => {
  const metas = songState.measureMeta
  const sections = songSections(metas)
  const all = sections.length > 0 ? sections : [{ text: '', startBlock: 0, endBlock: metas.length }]
  return all.map((section) => ({
    startBlock: section.startBlock,
    name: sections.length > 0 ? sectionName(section) : '',
    bars: Array.from({ length: section.endBlock - section.startBlock }, (_, i) => section.startBlock + i),
  }))
})

const names = (bar: number) =>
  chordsOfBar(songState.measureMeta[bar])
    .map(({ name }) => name)
    .join(' ')

const beats = computed(() => {
  const meta = songState.measureMeta[selected.value]
  const ticks = 64 / (meta?.denominator ?? 4)
  const chords = chordsOfBar(meta)
  const places = Array.from({ length: meta?.numerator ?? 4 }, (_, i) => ({ tick: i * ticks, number: String(i + 1) }))
  // chords between the beats have their own button
  for (const { tick } of chords)
    if (!places.some((place) => place.tick === tick)) places.push({ tick, number: `${Math.floor(tick / ticks) + 1}+` })
  return places
    .sort((a, b) => a.tick - b.tick)
    .map(({ tick, number }) => ({
      at: starts.value[selected.value] + tick,
      number,
      name: chords.find((chord) => chord.tick === tick)?.name,
    }))
})

/** To the bar's first chord, else its start. */
function select(bar: number): void {
  at.value = starts.value[bar] + (chordsOfBar(songState.measureMeta[bar])[0]?.tick ?? 0)
}

watch(
  () => isDialogOpen(DIALOGS.CHORD_LINE.id),
  (open) => open && select(Math.min(selectionState.cursor.blockId, songState.measureMeta.length - 1)),
  { immediate: true },
)
// another song, or bars deleted
watch(
  () => songState.measureMeta.length,
  (count) => selected.value >= count - 1 && at.value >= starts.value[count] && select(Math.max(0, count - 1)),
)
</script>

<style scoped>
.chord-list {
  min-width: min(300px, 100%);
}

.chord-list__intro {
  max-width: 60ch;
  margin: 0;
  color: var(--color-text-muted);
  font-size: var(--text-sm);
  line-height: 1.5;
}

.chord-list__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.chord-list__bars {
  max-height: 32vh;
  overflow-y: auto;
}

.chord-list__section {
  margin: 8px 0 4px;
  color: var(--color-text-secondary);
  font-size: var(--text-sm);
  font-weight: 600;
}

.chord-list__grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 4px;
  padding: 2px;
}

.chord-list__bar {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  min-height: 44px;
  padding: 4px 6px;
  overflow: hidden;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
  background: var(--color-surface-raised);
  color: var(--color-text);
  font: inherit;
  font-weight: 600;
  line-height: 1.35;
  text-align: left;
  white-space: nowrap;
  cursor: pointer;
}

.chord-list__bar small {
  color: var(--color-text-muted);
  font-size: 11px;
  font-weight: 400;
}

/* read out, not shown */
.chord-list__spoken {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
}

.chord-list__bar--going-on {
  background: none;
  color: var(--color-text-muted);
}

.chord-list__bar[aria-pressed='true'],
.chord-list__bar[aria-pressed='true'] small {
  border-color: var(--color-accent);
  background: var(--color-accent-soft);
  color: var(--color-on-accent-soft);
}

.chord-list__bar:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: 1px;
}

.chord-list__beats {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.chord-list__beats .chord-chip {
  flex: 1;
  min-height: 36px;
}
</style>
