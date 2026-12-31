<template>
  <div class="phone-stepper" role="group" :aria-label="label">
    <button :id="lessId" type="button" class="phone-icon-button" :aria-label="`${label}: less`" @click="emit('step', -1)">−</button>
    <output :id="valueId">{{ value }}</output>
    <button :id="moreId" type="button" class="phone-icon-button" :aria-label="`${label}: more`" @click="emit('step', 1)">+</button>
  </div>
</template>

<script setup lang="ts">
defineProps<{ label: string; value: string; valueId?: string; lessId?: string; moreId?: string }>()
const emit = defineEmits<{ step: [by: -1 | 1] }>()
</script>
