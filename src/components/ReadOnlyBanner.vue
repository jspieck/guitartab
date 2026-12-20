<template>
  <!-- Read-only mode (Big win 22): a song from a #song= link, or one being edited in another tab. -->
  <div id="readOnlyBanner" class="read-only-banner" role="region" aria-label="Read-only">
    <span class="read-only-banner__text">
      <strong>{{ readOnlyState.title }}</strong>
      <span class="read-only-banner__muted">· {{ explanation }}</span>
    </span>
    <button id="readOnlyLeave" type="button" class="read-only-banner__action" @click="leaveReadOnly">
      {{ readOnlyState.reason === 'link' ? 'Edit a copy' : 'Edit here' }}
    </button>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { leaveReadOnly, readOnlyState } from '../stores/readOnlyState'

const explanation = computed(() =>
  readOnlyState.reason === 'link'
    ? 'opened from a link, read-only'
    : 'read-only here: this song is being edited in another tab',
)
</script>

<style scoped>
.read-only-banner {
  position: fixed;
  /* where the shared-song banner sits: below the toolbar and the notification row */
  top: 164px;
  left: 16px;
  /* over the tab, under dialogs (from 200) */
  z-index: 150;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 12px;
  max-width: min(560px, calc(100vw - 32px));
  padding: 8px 10px 8px 14px;
  border-radius: 8px;
  background: var(--color-inverse);
  color: var(--color-inverse-text);
  box-shadow: 0 8px 24px color-mix(in srgb, var(--color-shadow) 20%, transparent);
  font-size: 13px;
}

:global(#content.layout-compact) .read-only-banner {
  top: auto;
  bottom: 16px;
  left: 16px;
  right: 16px;
}

.read-only-banner__text {
  min-width: 0;
  overflow-wrap: anywhere;
}

.read-only-banner__muted {
  margin-left: 0.3em;
  opacity: 0.8;
}

.read-only-banner__action {
  border: 0;
  border-radius: 6px;
  padding: 6px 10px;
  background: var(--color-accent);
  color: var(--color-on-accent);
  font: inherit;
  cursor: pointer;
}
</style>
