<template>
  <BaseModal :modal-id="DIALOGS.SHARE.id">
    <template #title>Share “{{ params?.title }}”</template>
    <div class="modal-stack share-modal">
      <p class="share-muted">
        Anyone with a link can open the song read-only, without an account, and always sees your newest version. Links
        aren't listed anywhere; turn one off and it stops working at once.
      </p>

      <section class="share-new" aria-label="New link">
        <template v-if="view">
          <label v-if="view.loop" class="share-check">
            <input id="shareWithLoop" v-model="withLoop" type="checkbox" />
            Loop {{ view.loop.start === view.loop.end ? `bar ${view.loop.start + 1}` : `bars ${view.loop.start + 1}–${view.loop.end + 1}` }}
          </label>
          <label v-else-if="view.bar > 0" class="share-check">
            <input id="shareFromBar" v-model="withBar" type="checkbox" />
            Start at bar {{ view.bar + 1 }}
          </label>
          <label v-if="view.speed !== 100" class="share-check">
            <input id="shareWithSpeed" v-model="withSpeed" type="checkbox" />
            Play at {{ view.speed }} % speed
          </label>
        </template>
        <p v-else class="share-muted">
          Open the song in the editor to start the link at a bar or a loop and to give it a preview picture.
        </p>
        <div class="share-row">
          <label for="shareExpiry" class="share-label">Link works</label>
          <select id="shareExpiry" v-model="expiry" class="share-input">
            <option :value="null">until I turn it off</option>
            <option :value="1">for 1 day</option>
            <option :value="7">for 7 days</option>
            <option :value="30">for 30 days</option>
          </select>
          <button id="shareCreate" type="button" class="modal-primary-button" :disabled="busy" @click="create">Create link</button>
        </div>
      </section>

      <p v-if="message" id="shareStatus" class="share-status" :class="{ 'share-status--error': messageIsError }" role="status">{{ message }}</p>

      <p v-if="shares === null" class="share-muted">Loading links…</p>
      <ul v-else-if="shares.length" id="shareLinks" class="share-list">
        <li v-for="share in shares" :key="share.id" class="share-item" :class="{ 'share-item--off': !shareIsLive(share) }">
          <div class="share-row">
            <input
              class="share-input share-url"
              type="text"
              readonly
              :value="shareUrl(share.id)"
              :aria-label="`Link ${shareUrl(share.id)}`"
              @focus="($event.target as HTMLInputElement).select()"
            />
            <button type="button" class="modal-secondary-button" :disabled="!shareIsLive(share)" @click="copy(share)">Copy</button>
            <button v-if="canShareNatively" type="button" class="modal-secondary-button" :disabled="!shareIsLive(share)" @click="shareNatively(share)">
              Send…
            </button>
          </div>
          <p class="share-meta">
            <span v-if="share.takenDownAt" class="share-chip share-chip--warn">Taken down after a report</span>
            <span v-else-if="!shareIsLive(share)" class="share-chip">Expired</span>
            {{ metaText(share) }}
          </p>
          <button type="button" class="share-link-button" :disabled="busy" @click="turnOff(share)">Turn off</button>
        </li>
      </ul>
      <p v-else class="share-muted">No links yet.</p>
    </div>
  </BaseModal>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import BaseModal from '../BaseModal.vue'
import type { ShareCreatePayload, ShareMeta } from '../../types/backendApi'
import { DIALOGS } from '../../services/dialogs/dialogs'
import { getDialogHandler, type ShareDialogParams } from '../../services/dialogs/dialogHandlers'
import type { PlainModalHandler } from '../../services/dialogs/baseModalHandler'
import { errorText, shareApi, shareUrl } from '../../services/backend/accountApi'
import {
  copyText,
  describeShareView,
  editorShareView,
  refreshPreviews,
  shareIsLive,
  type EditorShareView,
} from '../../services/sharing/shareLinks'
import { libraryState } from '../../stores/libraryState'
import { announce } from '../../stores/announcerState'

/** Share links to a library song (Big win 49): make one, copy it, turn it off. */

const handler = getDialogHandler<PlainModalHandler<ShareDialogParams>>(DIALOGS.SHARE.id)
const params = computed(() => handler.params.value)

const shares = ref<ShareMeta[] | null>(null)
const busy = ref(false)
const message = ref('')
const messageIsError = ref(false)
const view = ref<EditorShareView | null>(null)
const withBar = ref(true)
const withLoop = ref(true)
const withSpeed = ref(true)
const expiry = ref<number | null>(null)
const canShareNatively = typeof navigator !== 'undefined' && typeof navigator.share === 'function'

function say(text: string, error = false) {
  message.value = text
  messageIsError.value = error
}

function metaText(share: ShareMeta): string {
  const parts = [describeShareView(share)]
  if (share.expiresAt && shareIsLive(share)) parts.push(`works until ${new Date(share.expiresAt).toLocaleDateString()}`)
  parts.push(share.views === 1 ? 'opened once' : `opened ${share.views} times`)
  return parts.filter(Boolean).join(' · ')
}

async function load(songId: string) {
  shares.value = null
  say('')
  // Bar, loop and speed only when the dialog is about the song the editor shows.
  view.value = libraryState.open?.songId === songId ? editorShareView() : null
  const result = await shareApi.list(songId)
  if (params.value?.songId !== songId) return
  if (!result.ok) {
    shares.value = []
    say(errorText(result.code), true)
    return
  }
  shares.value = result.data.shares
  // A link made before the latest edits gets the new first row.
  shares.value = await refreshPreviews(songId, result.data.shares)
}

function payload(): ShareCreatePayload {
  const options: ShareCreatePayload = { expiresInDays: expiry.value }
  const current = view.value
  if (!current) return options
  if (current.loop && withLoop.value) options.loop = current.loop
  else if (!current.loop && current.bar > 0 && withBar.value) options.bar = current.bar
  if (current.speed !== 100 && withSpeed.value) options.speed = current.speed
  return options
}

async function create() {
  const songId = params.value?.songId
  if (!songId || busy.value) return
  busy.value = true
  try {
    const result = await shareApi.create(songId, payload())
    if (!result.ok) {
      say(errorText(result.code), true)
      return
    }
    shares.value = [result.data.share, ...(shares.value ?? [])]
    const copied = await copyText(shareUrl(result.data.share.id))
    say(copied ? 'Link created and copied.' : 'Link created.')
    announce(copied ? 'Link created and copied' : 'Link created')
    shares.value = await refreshPreviews(songId, shares.value)
  } finally {
    busy.value = false
  }
}

async function copy(share: ShareMeta) {
  const copied = await copyText(shareUrl(share.id))
  say(copied ? 'Link copied.' : 'Select the link and copy it.', !copied)
}

function shareNatively(share: ShareMeta) {
  void navigator
    .share({ title: params.value?.title ?? 'A song', url: shareUrl(share.id) })
    .catch(() => {
      // Cancelled by the user.
    })
}

async function turnOff(share: ShareMeta) {
  if (!window.confirm('Turn this link off? It stops working at once, also for people who already have it.')) return
  busy.value = true
  try {
    const result = await shareApi.remove(share.id)
    if (!result.ok && result.code !== 'NOT_FOUND') {
      say(errorText(result.code), true)
      return
    }
    shares.value = (shares.value ?? []).filter((item) => item.id !== share.id)
    say('Link turned off.')
  } finally {
    busy.value = false
  }
}

watch(
  () => params.value?.songId,
  (songId) => {
    if (songId) void load(songId)
  },
  { immediate: true },
)
</script>

<style scoped>
.share-modal {
  width: min(386px, calc(100vw - 66px));
}

.share-muted,
.share-meta {
  margin: 0;
  font-size: 13px;
  line-height: 1.4;
  color: var(--color-text-muted);
}

.share-new {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px;
  border-radius: 8px;
  background: var(--color-surface-sunken);
  border: 1px solid var(--color-divider);
}

.share-check {
  display: flex;
  gap: 8px;
  align-items: center;
  font-size: 13px;
}

.share-row {
  display: flex;
  gap: 8px;
  align-items: center;
  flex-wrap: wrap;
}

.share-label {
  font-size: 13px;
}

.share-input {
  flex: 1;
  min-width: 120px;
  padding: 6px 8px;
  border: 1px solid var(--color-border-strong);
  border-radius: 6px;
  background: var(--color-field);
  color: var(--color-text);
  font: inherit;
  font-size: 13px;
}

.share-url {
  min-width: 180px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 12px;
}

.share-status {
  margin: 0;
  font-size: 13px;
  color: var(--color-text-muted);
}

.share-status--error {
  color: var(--color-danger-strong);
}

.share-list {
  list-style: none;
  margin: 0;
  padding: 0;
  max-height: min(40vh, 360px);
  overflow-y: auto;
  border-top: 1px solid var(--color-divider);
}

.share-item {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 4px;
  padding: 10px 0;
  border-bottom: 1px solid var(--color-divider);
}

.share-item .share-row {
  align-self: stretch;
}

.share-item--off .share-url {
  text-decoration: line-through;
  color: var(--color-text-muted);
}

.share-chip {
  display: inline-block;
  margin-right: 4px;
  padding: 1px 6px;
  border-radius: 999px;
  background: var(--color-surface-raised);
  color: var(--color-text-secondary);
  font-size: 11px;
}

.share-chip--warn {
  background: var(--color-danger-soft);
  color: var(--color-danger-strong);
}

.share-link-button {
  padding: 0;
  border: none;
  background: none;
  color: var(--color-accent-strong);
  font: inherit;
  font-size: 13px;
  text-decoration: underline;
  cursor: pointer;
}

.share-link-button:disabled {
  color: var(--color-text-faint);
  cursor: default;
}
</style>
