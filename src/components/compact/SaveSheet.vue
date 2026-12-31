<template>
  <button v-for="option in EXPORT_OPTIONS" :id="`compactSave-${option.format}`" :key="option.format" type="button" class="phone-line" @click="save(option.format)">
    <span class="phone-line__label">{{ option.label }}<small>{{ option.hint }}</small></span>
  </button>
  <PhoneEntryLine v-for="entry in PHONE_MENU_ENTRIES.more" :key="entry.id" :entry="entry" />
</template>

<script setup lang="ts">
import PhoneEntryLine from './PhoneEntryLine.vue'
import { PHONE_MENU_ENTRIES } from '../../services/phoneMenu'
import { closePhoneSheet } from '../../stores/phoneShellState'
import { EXPORT_OPTIONS, exportSongAs, type ExportFormat } from '../../utils/exportFormats'

function save(format: ExportFormat): void {
  closePhoneSheet()
  exportSongAs(format)
}
</script>
