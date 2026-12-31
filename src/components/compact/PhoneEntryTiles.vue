<template>
  <div class="phone-tiles">
    <button v-for="entry in entries" :id="entry.id" :key="entry.id" type="button" class="phone-tile" @click="runEntry(entry)">
      <AppIcon :name="entry.icon" :size="24" />
      <span>{{ entry.label }}</span>
    </button>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import AppIcon from '../AppIcon.vue'
import { PHONE_MENU_ENTRIES, type PhoneMenuSection } from '../../services/phoneMenu'
import { runEntry } from './runEntry'

const props = defineProps<{ section: PhoneMenuSection }>()
const entries = computed(() => PHONE_MENU_ENTRIES[props.section].filter((entry) => entry.shown?.() ?? true))
</script>
