<template>
  <BaseModal :modal-id="DIALOGS.LIBRARY.id">
    <template #title>My library</template>
    <div class="modal-stack library-modal">
      <p v-if="!libraryState.checked" class="library-muted">Checking your account…</p>

      <SignInForm v-else-if="!libraryState.user" :email-links="libraryState.emailLinks" @signed-in="onSignedIn" />

      <template v-else>
        <div class="library-account">
          <span>
            Signed in as <strong>{{ libraryState.user.displayName || libraryState.user.email }}</strong>
          </span>
          <span class="library-account__links">
            <a id="libraryAccountPage" href="account.html" target="_blank" rel="noopener">Account</a>
            <button id="librarySignOut" type="button" class="library-link-button" @click="onSignOut">Sign out</button>
          </span>
        </div>

        <section class="library-current" aria-label="The open song">
          <template v-if="libraryState.open">
            <p class="library-current__text">
              <strong>{{ libraryState.open.title }}</strong> is in your library. Your edits are saved there automatically.
            </p>
            <div class="library-current__row">
              <p id="librarySyncStatus" class="library-status" :data-status="libraryState.status" role="status">{{ statusText }}</p>
              <button id="libraryShareCurrent" type="button" class="modal-secondary-button" @click="shareOpenSong">
                Share…
              </button>
            </div>
          </template>
          <template v-else>
            <p class="library-current__text">The open song is not in your library yet.</p>
            <div class="library-save-row">
              <input
                id="librarySaveFolder"
                v-model.trim="saveFolder"
                class="library-input"
                type="text"
                list="libraryFolders"
                maxlength="100"
                placeholder="Folder (optional)"
                aria-label="Folder for the song"
              />
              <button id="librarySaveCurrent" type="button" class="modal-primary-button" :disabled="busy" @click="saveCurrent">
                Save to my library
              </button>
            </div>
          </template>
          <p v-if="libraryState.pendingSongs > 0" class="library-muted">
            {{ libraryState.pendingSongs === 1 ? 'One song has' : `${libraryState.pendingSongs} songs have` }} edits on this
            device that wait to be sent.
          </p>
        </section>

        <div class="library-filters">
          <input
            id="librarySearch"
            v-model="query"
            class="library-input"
            type="search"
            placeholder="Search title, artist, tag"
            aria-label="Search your songs"
          />
          <select v-if="folders.length" id="libraryFolderFilter" v-model="folderFilter" class="library-input" aria-label="Folder">
            <option :value="ALL">All folders</option>
            <option value="">No folder</option>
            <option v-for="folder in folders" :key="folder" :value="folder">{{ folder }}</option>
          </select>
        </div>
        <datalist id="libraryFolders">
          <option v-for="folder in folders" :key="folder" :value="folder" />
        </datalist>

        <p v-if="loading && songs.length === 0" class="library-muted">Loading your songs…</p>
        <p v-else-if="loadError" class="library-error" role="alert">
          {{ loadError }}
          <button type="button" class="modal-secondary-button" @click="refresh">Try again</button>
        </p>
        <p v-else-if="songs.length === 0" class="library-muted">
          No songs yet. Open or write a song and choose “Save to my library”.
        </p>
        <p v-else-if="shown.length === 0" class="library-muted">No song matches.</p>

        <ul v-if="shown.length" id="librarySongs" class="library-list">
          <li v-for="song in shown" :key="song.id" class="library-song" :class="{ 'library-song--open': song.id === libraryState.open?.songId }">
            <div class="library-song__row">
              <div class="library-song__meta">
                <strong class="library-song__title">{{ song.title }}</strong>
                <span class="library-song__details">
                  {{ [song.artist, tracksText(song.trackCount), `changed ${formatDate(song.updatedAt)}`].filter(Boolean).join(' · ') }}
                </span>
                <span v-if="song.folder || song.tags.length" class="library-song__chips">
                  <span v-if="song.folder" class="library-chip">{{ song.folder }}</span>
                  <span v-for="tag in song.tags" :key="tag" class="library-chip" :class="{ 'library-chip--warn': tag === CONFLICT_TAG }">{{ tag }}</span>
                </span>
              </div>
              <div class="library-song__buttons">
                <button type="button" class="modal-primary-button" :disabled="busy" :aria-label="`Open ${song.title}`" @click="open(song)">
                  {{ song.id === libraryState.open?.songId ? 'Reload' : 'Open' }}
                </button>
                <button
                  type="button"
                  class="modal-secondary-button"
                  :aria-expanded="expanded === song.id"
                  :aria-label="`More for ${song.title}`"
                  @click="toggleDetails(song)"
                >
                  More
                </button>
              </div>
            </div>

            <div v-if="expanded === song.id" class="library-song__details-panel">
              <div class="library-save-row">
                <input
                  v-model.trim="moveFolder"
                  class="library-input"
                  type="text"
                  list="libraryFolders"
                  maxlength="100"
                  placeholder="No folder"
                  :aria-label="`Folder of ${song.title}`"
                />
                <button type="button" class="modal-secondary-button" :disabled="busy || moveFolder === song.folder" @click="move(song)">
                  Move
                </button>
                <button type="button" class="modal-secondary-button" @click="share(song.id, song.title)">Share…</button>
                <button type="button" class="modal-secondary-button library-danger" :disabled="busy" @click="remove(song)">Delete</button>
              </div>
              <p class="library-subheading">Saved versions</p>
              <p v-if="revisions === null" class="library-muted">Loading…</p>
              <ul v-else class="library-revisions">
                <li v-for="revision in revisions" :key="revision.revision">
                  <span>
                    {{ formatDate(revision.createdAt) }}
                    <span class="library-muted">{{ revision.device ? `· ${revision.device}` : '' }} · {{ formatBytes(revision.sizeBytes) }}</span>
                    <span v-if="revision.revision === song.revision" class="library-chip">current</span>
                  </span>
                  <span v-if="revision.revision !== song.revision" class="library-revisions__buttons">
                    <button type="button" class="library-link-button" :disabled="busy" @click="openVersion(song, revision.revision)">View</button>
                    <button type="button" class="library-link-button" :disabled="busy" @click="restore(song, revision.revision)">Restore</button>
                  </span>
                </li>
              </ul>
            </div>
          </li>
        </ul>

        <p v-if="usage" id="libraryUsage" class="library-muted">
          {{ usage.songs }} of {{ usage.maxSongs }} songs · {{ formatBytes(usage.bytes) }} of {{ formatBytes(usage.maxBytes) }}
        </p>
      </template>
    </div>
  </BaseModal>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import BaseModal from '../BaseModal.vue'
import SignInForm from './SignInForm.vue'
import type { AccountUser, LibraryRevision, LibrarySongMeta, LibraryUsage } from '../../types/backendApi'
import { DIALOGS, closeDialog, openDialog } from '../../services/dialogs/dialogs'
import { errorText, formatBytes, libraryApi } from '../../services/backend/accountApi'
import {
  CONFLICT_TAG,
  openLibrarySong,
  refreshAccount,
  saveCurrentSongToLibrary,
  signOut,
  signedIn,
  unlinkOpenSong,
} from '../../services/library/librarySync'
import { libraryState } from '../../stores/libraryState'
import { showNotification } from '../../stores/notificationState'
import { announce } from '../../stores/announcerState'

/** The song library (Big win 48): sign in, save the open song, open, move, delete, versions. */

const ALL = '\u0000all'

const songs = ref<LibrarySongMeta[]>([])
const usage = ref<LibraryUsage | null>(null)
const loading = ref(false)
const loadError = ref('')
const busy = ref(false)
const query = ref('')
const folderFilter = ref(ALL)
const saveFolder = ref('')
const expanded = ref<string | null>(null)
const revisions = ref<LibraryRevision[] | null>(null)
const moveFolder = ref('')

const folders = computed(() => [...new Set(songs.value.map((song) => song.folder).filter(Boolean))].sort())

// Filtered here: the whole library is at most a few hundred rows.
const shown = computed(() => {
  const needle = query.value.trim().toLowerCase()
  return songs.value.filter((song) => {
    if (folderFilter.value !== ALL && song.folder !== folderFilter.value) return false
    if (!needle) return true
    return [song.title, song.artist, ...song.tags].some((text) => text.toLowerCase().includes(needle))
  })
})

const statusText = computed(() => {
  switch (libraryState.status) {
    case 'pending':
    case 'saving':
      return 'Saving…'
    case 'offline':
      return 'Offline: your edits are kept on this device and sent when the connection is back.'
    case 'signed-out':
      return 'Sign in again to send your edits.'
    case 'error':
      return "Your last edits couldn't be saved to the library."
    default:
      return libraryState.savedAt ? `Saved ${new Date(libraryState.savedAt).toLocaleTimeString()}.` : 'Saved.'
  }
})

function formatDate(iso: string): string {
  const date = new Date(iso)
  const sameDay = date.toDateString() === new Date().toDateString()
  return sameDay ? date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : date.toLocaleDateString()
}

function tracksText(count: number): string {
  return count === 1 ? '1 track' : `${count} tracks`
}

async function refresh() {
  if (!libraryState.user) return
  loading.value = true
  loadError.value = ''
  const result = await libraryApi.list()
  loading.value = false
  if (!result.ok) {
    if (result.code === 'UNAUTHORIZED') libraryState.user = null
    loadError.value = errorText(result.code)
    return
  }
  songs.value = result.data.songs
  usage.value = result.data.usage
}

function onSignedIn(user: AccountUser) {
  signedIn(user)
  announce(`Signed in as ${user.email}`)
  void refresh()
}

async function onSignOut() {
  await signOut()
  songs.value = []
  usage.value = null
  announce('Signed out')
}

async function withBusy(task: () => Promise<void>) {
  if (busy.value) return
  busy.value = true
  try {
    await task()
  } finally {
    busy.value = false
  }
}

function saveCurrent() {
  void withBusy(async () => {
    if (await saveCurrentSongToLibrary(saveFolder.value)) {
      saveFolder.value = ''
      await refresh()
    }
  })
}

function open(song: LibrarySongMeta) {
  void withBusy(async () => {
    if (await openLibrarySong(song.id)) closeDialog(DIALOGS.LIBRARY)
  })
}

/** Share links (Big win 49), in their own dialog over this one. */
function share(songId: string, title: string) {
  void openDialog(DIALOGS.SHARE, { songId, title })
}

function shareOpenSong() {
  if (libraryState.open) share(libraryState.open.songId, libraryState.open.title)
}

function openVersion(song: LibrarySongMeta, revision: number) {
  void withBusy(async () => {
    if (await openLibrarySong(song.id, revision)) {
      closeDialog(DIALOGS.LIBRARY)
      showNotification(`This is an older version of "${song.title}". Edits to it are not saved to the library.`)
    }
  })
}

async function loadRevisions(song: LibrarySongMeta) {
  revisions.value = null
  const result = await libraryApi.revisions(song.id)
  revisions.value = result.ok ? result.data.revisions : []
}

function toggleDetails(song: LibrarySongMeta) {
  if (expanded.value === song.id) {
    expanded.value = null
    return
  }
  expanded.value = song.id
  moveFolder.value = song.folder
  void loadRevisions(song)
}

function replaceSong(updated: LibrarySongMeta) {
  songs.value = songs.value.map((song) => (song.id === updated.id ? updated : song))
}

function move(song: LibrarySongMeta) {
  void withBusy(async () => {
    const result = await libraryApi.patch(song.id, { folder: moveFolder.value })
    if (result.ok) replaceSong(result.data.song)
    else showNotification(errorText(result.code), 'error')
  })
}

function remove(song: LibrarySongMeta) {
  if (!window.confirm(`Delete "${song.title}" from your library, with all its saved versions? This can't be undone.`)) return
  void withBusy(async () => {
    const result = await libraryApi.remove(song.id)
    if (!result.ok) {
      showNotification(errorText(result.code), 'error')
      return
    }
    if (libraryState.open?.songId === song.id) unlinkOpenSong()
    expanded.value = null
    await refresh()
    announce(`Deleted ${song.title}`)
  })
}

function restore(song: LibrarySongMeta, revision: number) {
  void withBusy(async () => {
    const result = await libraryApi.restore(song.id, revision)
    if (!result.ok) {
      showNotification(errorText(result.code), 'error')
      return
    }
    replaceSong(result.data.song)
    await loadRevisions(result.data.song)
    const isOpen = libraryState.open?.songId === song.id
    showNotification(
      `Restored the version from ${formatDate(revisions.value?.find((r) => r.revision === revision)?.createdAt ?? song.updatedAt)}.`,
      'info',
      isOpen ? { label: 'Load it', run: () => void openLibrarySong(song.id) } : undefined,
    )
  })
}

watch(
  () => libraryState.user?.id,
  (id, previous) => {
    if (id && id !== previous) void refresh()
  },
)

// The list follows saves made while the dialog is open (a new version, a conflict copy).
watch(
  () => [libraryState.open?.songId, libraryState.open?.revision],
  () => {
    if (libraryState.user) void refresh()
  },
)

onMounted(async () => {
  if (!libraryState.checked) await refreshAccount()
  await refresh()
})
</script>

<style scoped>
.library-modal {
  /* The shared dialog maximum (420 px) less the body padding, as the example songs. */
  width: min(386px, calc(100vw - 66px));
}

.library-muted {
  margin: 0;
  font-size: 13px;
  color: var(--color-text-muted);
  line-height: 1.4;
}

.library-error {
  margin: 0;
  color: var(--color-danger-strong);
}

.library-account {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  font-size: 13px;
}

.library-account__links {
  display: flex;
  gap: 12px;
}

.library-account a,
.library-link-button {
  padding: 0;
  border: none;
  background: none;
  color: var(--color-accent-strong);
  font: inherit;
  font-size: 13px;
  text-decoration: underline;
  cursor: pointer;
}

.library-link-button:disabled {
  color: var(--color-text-faint);
  cursor: default;
}

.library-current {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px;
  border-radius: 8px;
  background: var(--color-surface-sunken);
  border: 1px solid var(--color-divider);
}

.library-current__text {
  margin: 0;
  line-height: 1.4;
}

.library-current__row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.library-status {
  margin: 0;
  font-size: 13px;
  color: var(--color-text-muted);
}

.library-status[data-status='offline'],
.library-status[data-status='signed-out'],
.library-status[data-status='error'] {
  color: var(--color-danger-strong);
}

.library-save-row,
.library-filters {
  display: flex;
  gap: 8px;
  align-items: center;
  flex-wrap: wrap;
}

.library-input {
  flex: 1;
  min-width: 140px;
  padding: 6px 8px;
  border: 1px solid var(--color-border-strong);
  border-radius: 6px;
  background: var(--color-field);
  color: var(--color-text);
  font: inherit;
  font-size: 13px;
}

.library-list {
  list-style: none;
  margin: 0;
  padding: 0;
  max-height: min(50vh, 460px);
  overflow-y: auto;
  border-top: 1px solid var(--color-divider);
}

.library-song {
  padding: 10px 0;
  border-bottom: 1px solid var(--color-divider);
}

.library-song--open .library-song__title::after {
  content: ' (open)';
  font-weight: 400;
  color: var(--color-text-muted);
}

.library-song__row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.library-song__meta {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  line-height: 1.35;
}

.library-song__title {
  font-size: 14px;
  overflow-wrap: anywhere;
}

.library-song__details {
  font-size: 12px;
  color: var(--color-text-muted);
}

.library-song__chips {
  display: flex;
  gap: 4px;
  flex-wrap: wrap;
}

.library-chip {
  display: inline-block;
  padding: 1px 6px;
  border-radius: 999px;
  background: var(--color-surface-raised);
  color: var(--color-text-secondary);
  font-size: 11px;
}

.library-chip--warn {
  background: var(--color-danger-soft);
  color: var(--color-danger-strong);
}

.library-song__buttons {
  display: flex;
  gap: 6px;
  flex-shrink: 0;
}

.library-song__details-panel {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-top: 8px;
  padding: 8px 10px;
  border-radius: 6px;
  background: var(--color-surface-sunken);
}

.library-subheading {
  margin: 4px 0 0;
  font-size: 12px;
  font-weight: 600;
  color: var(--color-text-muted);
}

.library-revisions {
  list-style: none;
  margin: 0;
  padding: 0;
  font-size: 13px;
}

.library-revisions li {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  padding: 3px 0;
}

.library-revisions__buttons {
  display: flex;
  gap: 10px;
  flex-shrink: 0;
}

.library-danger {
  color: var(--color-danger-strong);
}
</style>
