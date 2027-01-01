<template>
  <!-- The chord line's name among the sequencer's rows (columns: Sequencer.vue, sequencer.scss). -->
  <div id="chordRowLabel" class="seqRow disable-select chord-row-label">
    <span class="seqRow__stripe chord-row-label__stripe"></span>
    <span class="seqRow__iconBtn seqRow__masterIcon"><AppIcon name="slash-beat" :size="18" /></span>
    <button id="chordRowName" type="button" class="seqRow__name" aria-haspopup="menu" :aria-expanded="menu" v-hint="'The song’s chords: fill them from the tracks, write them above the tab'" @click="menu = !menu">Chords</button>
    <span></span><span></span>
    <template v-if="showEffects"><span></span><span></span></template>
    <button id="chordRowMenu" ref="opener" type="button" class="seqRow__menu seq-icon-button" aria-label="Chord line menu" aria-haspopup="menu" :aria-expanded="menu" v-hint="'Chord line: fill, write above the tab, clear'" @click="menu = !menu"><AppIcon name="more" /></button>
    <SeqPopover v-if="menu && opener" label="Chord line" :anchor="opener" @close="menu = false">
      <button id="chordAtCursor" type="button" role="menuitem" class="seq-popover__item" @click="run(pickAtCursor)"><AppIcon name="edit" />Chord at the cursor…</button>
      <button id="chordFill" type="button" role="menuitem" class="seq-popover__item" :disabled="source == null" @click="run(fillChordLine)"><AppIcon name="bar-add" />{{ source == null ? 'Fill from a track’s chord names' : `Fill from the chord names on ${trackName(source)}` }}</button>
      <button id="chordWrite" type="button" role="menuitem" class="seq-popover__item" :disabled="empty || drums" @click="run(() => writeChordsToTrack(Song.currentTrackId))"><AppIcon name="text" />Write above the tab of {{ trackName(Song.currentTrackId) }}</button>
      <button id="chordLineDialog" type="button" role="menuitem" class="seq-popover__item" @click="run(() => openDialog(DIALOGS.CHORD_LINE))"><AppIcon name="chords" />Show as a list…</button>
      <div class="seq-popover__separator" role="separator" />
      <button id="chordRowHide" type="button" role="menuitem" class="seq-popover__item" @click="run(() => (sequencerState.chordRow = false))"><AppIcon name="eye" />Hide this row</button>
      <button id="chordClear" type="button" role="menuitem" class="seq-popover__item seq-popover__item--danger" :disabled="empty" @click="run(clearChordLine)"><AppIcon name="trash" />Delete all chords of the line</button>
    </SeqPopover>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import AppIcon from '../AppIcon.vue'
import { vHint } from '../../composables/vHint'
import Song from '../../stores/song'
import { songState } from '../../stores/songState'
import { selectionState } from '../../stores/selectionState'
import { sequencerState } from '../../stores/sequencerState'
import { DIALOGS, openDialog } from '../../services/dialogs/dialogs'
import { isDrumTrack } from '../../services/drumMixer'
import { clearChordLine, fillChordLine, trackWithChordNames, writeChordsToTrack } from '../../services/arranger/chordLineCommands'
import { beatStart } from '../../services/harmonyContext'
import { barStarts, hasChordLine } from '../../utils/chordLine'
import { chordRowState } from './chordRowState'
import SeqPopover from './SeqPopover.vue'

defineProps<{ showEffects: boolean }>()

const menu = ref(false)
const opener = ref<HTMLElement | null>(null)
const source = computed(() => (menu.value ? trackWithChordNames() : null))
const empty = computed(() => !hasChordLine(songState.measureMeta))
const drums = computed(() => menu.value && isDrumTrack(Song.currentTrackId))
const trackName = (trackId: number) => songState.tracks[trackId]?.name?.trim() || `Track ${trackId + 1}`

function run(action: () => unknown): void {
  menu.value = false
  // the picker opens once the menu is gone
  void nextTick(action)
}

function pickAtCursor(): void {
  const { trackId, blockId, voiceId, beatId } = selectionState.cursor
  const beats = Song.measures[trackId]?.[blockId]?.[voiceId] ?? []
  chordRowState.pick = { at: barStarts(songState.measureMeta)[blockId] + Math.round(beatStart(beats, beatId)) }
}
</script>

<style scoped>
.chord-row-label {
  cursor: default;
}

.chord-row-label__stripe {
  background: var(--color-accent);
}
</style>
