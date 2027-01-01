<template>
  <form class="seq-popover__form" @submit.prevent="submit">
    <label>
      {{ nameLabel }}
      <input v-model="text" name="sectionName" type="text" maxlength="40" list="sectionNames" autocomplete="off" required />
    </label>
    <datalist id="sectionNames">
      <option v-for="known in NAMES" :key="known" :value="known" />
    </datalist>
    <label v-if="bars != null">
      Bars
      <input v-model.number="count" name="sectionBars" type="number" min="1" max="64" required />
    </label>
    <div class="seq-popover__buttons">
      <button type="button" class="seq-popover__button" @click="emit('cancel')">Cancel</button>
      <button type="submit" class="seq-popover__button seq-popover__button--primary">{{ action }}</button>
    </div>
  </form>
</template>

<script setup lang="ts">
import { ref } from 'vue'

/** A section's name, and for a new one its length. */
const props = defineProps<{ nameLabel: string; action: string; name?: string; bars?: number }>()
const emit = defineEmits<{ done: [name: string, bars: number]; cancel: [] }>()

const NAMES = ['Intro', 'Verse', 'Pre-chorus', 'Chorus', 'Riff', 'Bridge', 'Solo', 'Breakdown', 'Outro']

const text = ref(props.name ?? '')
const count = ref(props.bars ?? 0)

function submit(): void {
  if (text.value.trim() !== '') emit('done', text.value.trim(), count.value)
}
</script>
