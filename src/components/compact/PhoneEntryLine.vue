<template>
  <button :id="entry.id" type="button" class="phone-line" :role="entry.on ? 'switch' : undefined" :aria-checked="entry.on?.()" @click="runEntry(entry)">
    <AppIcon :name="entry.icon" :size="22" />
    <span class="phone-line__label">{{ entry.label }}</span>
    <span v-if="entry.on" class="phone-switch" :class="{ 'is-on': entry.on() }" aria-hidden="true" />
  </button>
</template>

<script setup lang="ts">
import AppIcon from '../AppIcon.vue'
import type { PhoneMenuEntry } from '../../services/phoneMenu'
import { runEntry } from './runEntry'

defineProps<{ entry: PhoneMenuEntry }>()
</script>
