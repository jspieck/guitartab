<template>
  <div v-if="!hidden" id="sharedSongBanner" class="shared-banner" role="region" aria-label="Shared song">
    <template v-if="sharedSongState.status === 'loading'">
      <span>Opening the shared song…</span>
    </template>
    <template v-else-if="sharedSongState.status === 'error'">
      <span id="sharedSongError">{{ sharedSongState.error }}</span>
      <button type="button" class="shared-banner__action shared-banner__action--muted" @click="close">Start the editor</button>
    </template>
    <template v-else>
      <span class="shared-banner__text">
        <strong>{{ sharedSongState.title }}</strong>{{ sharedSongState.artist ? ` – ${sharedSongState.artist}` : '' }}
        <span class="shared-banner__muted">· shared{{ sharedSongState.sharedBy ? ` by ${sharedSongState.sharedBy}` : '' }}, read-only</span>
      </span>
      <span class="shared-banner__buttons">
        <button id="sharedSongSaveCopy" type="button" class="shared-banner__action" @click="saveCopy">Save a copy to my library</button>
        <button id="sharedSongReport" type="button" class="shared-banner__link" @click="report">Report</button>
        <button type="button" class="shared-banner__close" aria-label="Hide this bar" @click="hidden = true">
          <AppIcon name="close" :size="14" />
        </button>
      </span>
    </template>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import AppIcon from '../AppIcon.vue'
import { sharedSongState } from '../../stores/sharedSongState'

/**
 * The bar over a song opened from a share link (Big win 49): title, who shared it, "Save a copy
 * to my library" and "Report". Mounted by App.vue while a shared song is shown.
 */

const hidden = ref(false)

function viewer() {
  return import('../../services/sharing/sharedSongView')
}

function saveCopy() {
  void viewer().then(({ saveSharedCopy }) => saveSharedCopy())
}

function report() {
  void viewer().then(({ reportSharedSong }) => reportSharedSong())
}

function close() {
  void viewer().then(({ leaveSharedSong }) => leaveSharedSong())
}
</script>

<style scoped>
.shared-banner {
  position: fixed;
  /* Below the toolbar and below the row where notifications appear (centred at 108px), so
     an edit notice never covers its buttons. */
  top: 164px;
  left: 16px;
  /* Over the tab, under dialogs (from 200), so "Report" and the library dialog stay visible. */
  z-index: 150;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 12px;
  max-width: min(640px, calc(100vw - 32px));
  padding: 8px 10px 8px 14px;
  border-radius: 8px;
  background: var(--color-inverse);
  color: var(--color-inverse-text);
  box-shadow: 0 8px 24px color-mix(in srgb, var(--color-shadow) 20%, transparent);
  font-size: 13px;
}

:global(#content.layout-compact) .shared-banner {
  top: auto;
  bottom: 16px;
  left: 16px;
  right: 16px;
}

.shared-banner__text {
  min-width: 0;
  overflow-wrap: anywhere;
}

.shared-banner__muted {
  opacity: 0.8;
}

.shared-banner__buttons {
  display: flex;
  align-items: center;
  gap: 10px;
}

.shared-banner__action {
  border: 0;
  border-radius: 6px;
  padding: 6px 10px;
  background: var(--color-accent);
  color: var(--color-on-accent);
  font: inherit;
  cursor: pointer;
}

.shared-banner__action--muted {
  background: var(--color-inverse-raised);
  color: var(--color-inverse-text);
}

.shared-banner__link {
  padding: 0;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  text-decoration: underline;
  cursor: pointer;
}

.shared-banner__close {
  display: inline-flex;
  padding: 4px;
  border: 0;
  border-radius: 4px;
  background: none;
  color: inherit;
  cursor: pointer;
}

.shared-banner__close:hover {
  background: var(--color-inverse-raised);
}
</style>
