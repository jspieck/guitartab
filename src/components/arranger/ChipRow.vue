<template>
  <fieldset class="chord-picker__group">
    <legend>{{ label }}</legend>
    <button v-for="chord in chords" :key="chord.name" type="button" class="chord-chip" :title="chord.title"
      :aria-pressed="current == null ? undefined : chord.name === current" @click="emit('choose', chord.name)">
      {{ chord.name }}<small v-if="chord.note">{{ chord.note }}</small>
    </button>
  </fieldset>
</template>

<script setup lang="ts">
/** A labelled row of chords to pick from (styles in ChordPicker.vue). */
defineProps<{ label: string; chords: { name: string; note?: string; title?: string }[]; current?: string }>()
const emit = defineEmits<{ choose: [name: string] }>()
</script>
