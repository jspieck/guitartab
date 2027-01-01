<template>
  <SeqPopover ref="popover" :key="form ?? 'menu'" :label="form ? `${FORMS[form].action}: ${name}` : `Section ${name}`" :role="form ? 'dialog' : 'menu'"
    :anchor="anchor" :x="x" @close="emit('close')">
    <template v-if="form == null">
      <div class="seq-popover__title" role="presentation">{{ name }} · {{ length === 1 ? '1 bar' : `${length} bars` }}</div>
      <button v-if="!section.leadIn" id="sectionRename" type="button" role="menuitem" class="seq-popover__item" @click="form = 'rename'"><AppIcon name="edit" />Rename…</button>
      <button v-else id="sectionRename" type="button" role="menuitem" class="seq-popover__item" @click="form = 'rename'"><AppIcon name="edit" />Name this section…</button>
      <button id="sectionDuplicate" type="button" role="menuitem" class="seq-popover__item" @click="run(() => duplicateSection(startBlock))"><AppIcon name="add" />Duplicate</button>
      <button id="sectionEarlier" type="button" role="menuitem" class="seq-popover__item" :disabled="index <= 0" @click="move(-1)"><AppIcon name="bar-back" />Move earlier<kbd>Alt+←</kbd></button>
      <button id="sectionLater" type="button" role="menuitem" class="seq-popover__item" :disabled="index >= sections.length - 1" @click="move(1)"><AppIcon name="bar-forward" />Move later<kbd>Alt+→</kbd></button>
      <button id="sectionLonger" type="button" role="menuitem" class="seq-popover__item" @click="resize(1)"><AppIcon name="bar-add" />One bar longer<kbd>Alt+Shift+→</kbd></button>
      <button id="sectionShorter" type="button" role="menuitem" class="seq-popover__item" :disabled="length < 2" @click="resize(-1)"><AppIcon name="bar-remove" />One bar shorter<kbd>Alt+Shift+←</kbd></button>
      <div class="seq-popover__separator" role="separator" />
      <button id="sectionInsert" type="button" role="menuitem" class="seq-popover__item" @click="form = 'insert'"><AppIcon name="sections" />New section after this…</button>
      <button id="sectionCopy" type="button" role="menuitem" class="seq-popover__item" @click="run(() => copyBars(startBlock, section.endBlock))"><AppIcon name="document" />Copy its bars, all tracks</button>
      <button v-if="copied > 0" id="sectionPaste" type="button" role="menuitem" class="seq-popover__item" @click="run(() => pasteBarsBefore(section.endBlock))"><AppIcon name="save" />Insert the {{ copiedText }} after this</button>
      <div class="seq-popover__separator" role="separator" />
      <div class="seq-popover__title" role="presentation">Plays here</div>
      <button v-for="(track, trackId) in songState.tracks" :id="`sectionPlays_${trackId}`" :key="trackId" type="button" role="menuitemcheckbox" class="seq-popover__item"
        :aria-checked="plays(trackId)" @click="togglePlays(trackId)">
        <span class="seq-popover__check" aria-hidden="true">{{ { true: '✓', mixed: '–', false: '' }[`${plays(trackId)}`] }}</span>{{ track.name?.trim() || `Track ${trackId + 1}` }}
      </button>
      <div class="seq-popover__separator" role="separator" />
      <button id="sectionDelete" type="button" role="menuitem" class="seq-popover__item seq-popover__item--danger" @click="run(() => deleteSection(startBlock))"><AppIcon name="trash" />Delete section and its bars</button>
    </template>
    <SectionForm v-else v-bind="FORMS[form]" :name="form === 'rename' ? section.text : ''" @cancel="form = null" @done="submit" />
  </SeqPopover>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { songState } from '../../stores/songState'
import { muteBars, mutedIn } from '../../services/arranger/sectionMutes'
import AppIcon from '../AppIcon.vue'
import SeqPopover from './SeqPopover.vue'
import SectionForm from './SectionForm.vue'
import {
  copiedBarCount,
  copyBars,
  currentSections,
  deleteSection,
  duplicateSection,
  insertSection,
  moveSectionBy,
  pasteBarsBefore,
  renameSection,
  resizeSection,
  sectionName,
} from '../../services/arranger/sectionCommands'

/** Everything a section block can do, for the keyboard and the touch screen too. */
const props = defineProps<{ startBlock: number; anchor: HTMLElement; x?: number }>()
/** `moved`: the section's first bar now, to put the focus back on its block */
const emit = defineEmits<{ close: []; moved: [startBlock: number | null] }>()

const FORMS = {
  rename: { nameLabel: 'Name of the section', action: 'Rename', bars: undefined },
  insert: { nameLabel: 'Name of the new section', action: 'Insert', bars: 8 },
}

const form = ref<keyof typeof FORMS | null>(null)
// The menu is for the song as it was opened: every action closes it.
const sections = currentSections()
const index = sections.findIndex((section) => section.startBlock === props.startBlock)
const section = sections[Math.max(0, index)]
const name = sectionName(section)
const length = section.endBlock - section.startBlock
const copied = copiedBarCount()
const copiedText = computed(() => (copied === 1 ? 'copied bar' : `${copied} copied bars`))

/** Whether the track sounds in this section: a switch, so the menu stays open. */
function plays(trackId: number): boolean | 'mixed' {
  const muted = mutedIn(trackId, section.startBlock, section.endBlock)
  return muted === 'mixed' ? muted : !muted
}

function togglePlays(trackId: number): void {
  muteBars(trackId, section.startBlock, section.endBlock, plays(trackId) === true, name)
}

function run(action: () => unknown, focus: number | null = props.startBlock): void {
  emit('close')
  action()
  emit('moved', focus)
}

function move(step: -1 | 1): void {
  emit('close')
  emit('moved', moveSectionBy(props.startBlock, step))
}

function resize(by: number): void {
  run(() => resizeSection(props.startBlock, length + by))
}

function submit(text: string, bars: number): void {
  if (form.value === 'rename') run(() => renameSection(props.startBlock, text))
  else run(() => insertSection(section.endBlock, text, bars), section.endBlock)
}
</script>
