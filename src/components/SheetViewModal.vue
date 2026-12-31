<template>
  <!-- The sheet view panel as a sheet for phones, which don't mount the toolbar's view switcher. -->
  <BaseModal :modal-id="DIALOGS.SHEET_VIEW.id">
    <template #title>Sheet view</template>
    <SheetViewPanel layout-switch />
  </BaseModal>
</template>

<script setup lang="ts">
import BaseModal from './BaseModal.vue'
import SheetViewPanel from './toolbar/SheetViewPanel.vue'
import { DIALOGS } from '../services/dialogs/dialogs'
</script>
