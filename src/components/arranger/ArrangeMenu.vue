<template>
  <SeqPopover :key="form ?? 'menu'" :label="form ? FORMS[form].action : 'Arrange'" :role="form ? 'dialog' : 'menu'" :anchor="anchor" @close="emit('close')">
    <template v-if="form == null">
      <div class="seq-popover__title" role="presentation">Sections</div>
      <button id="arrangeSplit" type="button" role="menuitem" class="seq-popover__item" :disabled="startsHere" @click="form = 'split'"><AppIcon name="marker" />Start a section at this bar…</button>
      <button id="arrangeInsert" type="button" role="menuitem" class="seq-popover__item" @click="form = 'insert'"><AppIcon name="sections" />Insert an empty section here…</button>
      <button id="arrangeChordRow" type="button" role="menuitemcheckbox" class="seq-popover__item" :aria-checked="chordRow" @click="run(() => (sequencerState.chordRow = !chordRow))">
        <span class="seq-popover__check" aria-hidden="true">{{ chordRow ? '✓' : '' }}</span>Chord line above the tracks
      </button>
      <button id="arrangeWholeSong" type="button" role="menuitem" class="seq-popover__item" @click="run(() => zoomToSong(Song.measureMeta.length))"><AppIcon name="zoom-out" />Show the whole song</button>
      <button id="arrangeNormalZoom" type="button" role="menuitem" class="seq-popover__item" :disabled="sequencerState.barWidth === NORMAL_BAR" @click="run(zoomNormal)"><AppIcon name="zoom-in" />Bars at their normal width</button>
      <div class="seq-popover__separator" role="separator" />
      <div class="seq-popover__title" role="presentation">{{ empty ? 'Start from a song form' : 'Add a song form at the end' }}</div>
      <button v-for="songForm in SONG_FORMS" :id="`arrangeForm-${songForm.id}`" :key="songForm.id" type="button" role="menuitem" class="seq-popover__item" @click="run(() => addSongForm(songForm, bluesChords))">
        <span class="seq-popover__check" aria-hidden="true"></span>{{ songForm.name }}
      </button>
      <div class="seq-popover__separator" role="separator" />
      <div class="seq-popover__title" role="presentation">Bars on all tracks</div>
      <button id="arrangeCopyAll" type="button" role="menuitem" class="seq-popover__item" @click="run(() => copyBars(first, end))"><AppIcon name="document" />Copy {{ barsLabel }}</button>
      <button v-if="Song.tracks.length > 1" id="arrangeCopyTrack" type="button" role="menuitem" class="seq-popover__item" @click="run(() => copyBars(first, end, [Song.currentTrackId]))"><AppIcon name="document" />Copy {{ barsLabel }}, this track only</button>
      <button id="arrangePaste" type="button" role="menuitem" class="seq-popover__item" :disabled="copied === 0" @click="run(() => pasteBarsBefore(bar))"><AppIcon name="bar-add" />Insert {{ copiedLabel }} before this bar</button>
      <button id="arrangePasteOver" type="button" role="menuitem" class="seq-popover__item" :disabled="copied === 0" @click="run(() => pasteBarsOver(bar))"><AppIcon name="save" />Paste over the notes from this bar on</button>
      <button id="arrangeDelete" type="button" role="menuitem" class="seq-popover__item seq-popover__item--danger" @click="run(() => deleteBars(first, end))"><AppIcon name="trash" />Delete {{ barsLabel }}</button>
    </template>
    <SectionForm v-else v-bind="FORMS[form]" @cancel="form = null" @done="submit" />
  </SeqPopover>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import Song from '../../stores/song'
import { selectionState } from '../../stores/selectionState'
import { sequencerState } from '../../stores/sequencerState'
import { hasChordLine } from '../../utils/chordLine'
import { NORMAL_BAR, zoomNormal, zoomToSong } from './sequencerZoom'
import AppIcon from '../AppIcon.vue'
import SeqPopover from './SeqPopover.vue'
import SectionForm from './SectionForm.vue'
import { SONG_FORMS } from '../../services/arranger/songForms'
import { dominantChords } from '../../services/arranger/formChords'
import {
  addSongForm,
  copiedBarCount,
  copyBars,
  deleteBars,
  insertSection,
  pasteBarsBefore,
  pasteBarsOver,
  songIsEmpty,
  splitSection,
} from '../../services/arranger/sectionCommands'

/** The sequencer's Arrange menu: what isn't about one section block. */
defineProps<{ anchor: HTMLElement }>()
const emit = defineEmits<{ close: [] }>()

const FORMS = {
  split: { nameLabel: 'Name of the section', action: 'Start section', bars: undefined },
  insert: { nameLabel: 'Name of the new section', action: 'Insert', bars: 8 },
}
const form = ref<keyof typeof FORMS | null>(null)

const bar = selectionState.cursor.blockId
const startsHere = Song.measureMeta[bar]?.marker != null
const chordRow = sequencerState.chordRow ?? hasChordLine(Song.measureMeta)
const empty = songIsEmpty()
const copied = copiedBarCount()
/** The bars marked in the sequencer or the tab, else the cursor's bar. */
const [first, end] = markedBars()
const barsLabel = end - first === 1 ? 'this bar' : `the ${end - first} marked bars`
const copiedLabel = copied === 1 ? 'the copied bar' : copied === 0 ? 'copied bars' : `${copied} copied bars`

const bluesChords = (degrees: readonly string[]) => dominantChords(degrees, bar)

function markedBars(): [number, number] {
  if (sequencerState.rangeStart >= 0) return [sequencerState.rangeStart, sequencerState.rangeEnd + 1]
  const { rangeStart, rangeEnd } = selectionState
  if (rangeStart == null || rangeEnd == null) return [bar, bar + 1]
  const ends = [rangeStart.blockId, rangeEnd.blockId]
  return [Math.min(...ends), Math.max(...ends) + 1]
}

function run(action: () => unknown): void {
  emit('close')
  action()
}

function submit(name: string, bars: number): void {
  if (form.value === 'split') run(() => splitSection(bar, name))
  else run(() => insertSection(bar, name, bars))
}
</script>
