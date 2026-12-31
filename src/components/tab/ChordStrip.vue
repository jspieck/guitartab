<template>
  <!-- The song's chords once at the top of the phone's tab; its rows only name them. -->
  <g class="chord-strip">
    <g v-for="(chord, index) in chords" :key="index" :transform="`translate(${(index % columns.perLine) * columns.chordWidth}, ${Math.floor(index / columns.perLine) * STRIP_CHORD_HEIGHT})`">
      <text :x="columns.chordWidth / 2" y="11" font-family="Source Sans Pro" font-size="13px" font-weight="600" text-anchor="middle" class="chord-strip__name">{{ chord.name }}</text>
      <g :transform="`translate(${(columns.chordWidth - gridWidth) / 2}, 22) scale(${SCALE})`">
        <ChordDiagram :chord-data="{ ...chord, name: '' }" :x-offset="0" :y-offset="0" :num-strings="numStrings" />
      </g>
    </g>
  </g>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import ChordDiagram from './ChordDiagram.vue'
import { CHORD_DIAGRAM_STRING_SPACING } from './chordDiagramGeometry'
import { STRIP_CHORD_HEIGHT, stripColumns, type StripChord } from '../../utils/songChords'

const props = defineProps<{ chords: StripChord[]; width: number; numStrings: number }>()

const SCALE = 0.55
const gridWidth = computed(() => (props.numStrings - 1) * CHORD_DIAGRAM_STRING_SPACING * SCALE)
const columns = computed(() => stripColumns(props.chords.length, props.width))
</script>

<style scoped>
.chord-strip__name {
  fill: var(--tab-primary);
}
</style>
