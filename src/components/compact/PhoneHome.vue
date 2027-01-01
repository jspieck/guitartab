<template>
  <!-- The phone's start screen: on every visit but a browser's first, and from the song menu. It
       covers the song; whatever opens another one closes it. -->
  <div id="phoneHome" ref="root" class="phone-home phone-ui" role="main" aria-labelledby="phoneHomeTitle" tabindex="-1" @keydown.esc="onEscape">
    <div class="phone-home__page">
      <div class="phone-home__top">
        <img :src="publicUrl('favicon.svg')" alt="" width="32" height="32" />
        <h1 id="phoneHomeTitle">SereneTab</h1>
        <button v-if="fromMenu" id="homeClose" type="button" class="phone-icon-button" aria-label="Back to the song" @click="close">
          <AppIcon name="close" :size="22" />
        </button>
      </div>

      <div class="phone-home__start">
        <div v-if="latest" class="phone-home__latest">
          <button id="homeContinue" type="button" class="phone-home__song" @click="open(latest)">
            <span class="phone-picture"><img :src="instrumentIconSrc(latest.instrument)" alt="" /></span>
            <span class="phone-home__text">
              <span class="phone-home__hint">Continue</span>
              <strong>{{ latest.title }}</strong>
              <span class="phone-home__about">{{ about(latest) }}</span>
            </span>
          </button>
          <!-- The song as its neck, as under the tab (SongNeck.vue). -->
          <div class="song-neck__neck" aria-hidden="true">
            <i v-for="string in 4" :key="`string-${string}`" class="song-neck__string" :style="{ top: `${5 + string * 5.8}px` }" />
            <template v-for="fret in neckFrets(latest.bars)" :key="fret.fret">
              <i class="song-neck__fret" :style="{ left: part(fret.at) }" />
              <i v-if="fret.inlays > 0" class="song-neck__inlay" :style="{ left: part(fret.middle), top: '19px' }" />
            </template>
            <i class="song-neck__nut" />
            <i
              v-for="section in latest.sections"
              :key="section.start"
              class="song-neck__binding"
              :style="{ left: part(section.start), width: part(section.end - section.start), background: colour(section) }"
            />
          </div>
        </div>
        <p v-else-if="recentSongsState.loaded" class="phone-home__lead">
          Listen to guitar tabs, practise them and write your own. Songs you open are kept here.
        </p>

        <div class="phone-home__actions">
          <button
            v-for="action in actions"
            :id="action.id"
            :key="action.id"
            type="button"
            class="phone-tile"
            :class="{ 'phone-home__main': action.main }"
            @click="toolbarAction(action.action).run()"
          >
            <AppIcon :name="action.icon" :size="24" />
            <span>{{ action.label }}</span>
          </button>
        </div>
      </div>

      <section v-if="draft || others.length > 0" class="phone-home__recent" aria-labelledby="homeRecentTitle">
        <h2 id="homeRecentTitle">Recent songs</h2>
        <ul>
          <li v-if="draft">
            <button id="homeDraft" type="button" class="phone-home__row" @click="restoreDraft">
              <span class="phone-picture"><AppIcon name="history" :size="22" /></span>
              <span class="phone-home__text">
                <strong>{{ draft.title }}</strong>
                <small>Unsaved changes, {{ day(draft.savedAt) }}</small>
              </span>
            </button>
          </li>
          <li v-for="song in listed" :key="song.id" :data-song="song.id">
            <button type="button" class="phone-home__row" @click="open(song)">
              <span class="phone-picture"><img :src="instrumentIconSrc(song.instrument)" alt="" /></span>
              <span class="phone-home__text">
                <strong>{{ song.title }}</strong>
                <small>{{ about(song) }}</small>
              </span>
              <small class="phone-home__day">{{ day(song.usedAt) }}</small>
            </button>
            <button type="button" class="phone-icon-button phone-home__remove" :aria-label="`Remove ${song.title} from the list`" @click="remove(song)">
              <AppIcon name="close" :size="16" />
            </button>
          </li>
        </ul>
        <button v-if="listed.length < others.length" id="homeShowAll" type="button" class="phone-wide-button" @click="showAll = true">
          Show all {{ others.length }}
        </button>
        <p class="phone-home__note">Kept in this browser only. Save songs you care about as a file, too.</p>
      </section>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import '../../assets/css/phone.css'
import AppIcon from '../AppIcon.vue'
import type { IconName } from '../../assets/icons/icons'
import { instrumentIconSrc, publicUrl } from '../../data/instrumentData'
import { layoutModeState } from '../../stores/layoutModeState'
import { showNotification } from '../../stores/notificationState'
import Settings from '../../stores/settingsState'
import { hasBackend } from '../../services/backend/backendUrl'
import { toolbarAction } from '../../services/editor/toolbarActions'
import playback from '../../services/playback'
import { getRecoverableDraft, restoreAutosave, type AutosaveSnapshot } from '../../services/songAutosave'
import { songKey } from '../../services/offline/tabSync'
import {
  forgetRecentSong,
  openRecentSong,
  recentSongsState,
  startRecentSongs,
  type RecentSong,
} from '../../services/phoneHome/recentSongs'
import { dayLabel } from '../../services/phoneHome/dayLabel'
import { decompressGtContent } from '../../utils/gtSerialization'
import { neckFrets } from '../../utils/songNeck'
import { typedEventBus } from '../../utils/typedEventBus'

const LISTED_AT_FIRST = 6

const ACTIONS: { id: string; action: string; label: string; icon: IconName; main?: boolean }[] = [
  { id: 'homeNewSong', action: 'newSong', label: 'New song', icon: 'add', main: true },
  { id: 'homeOpenFile', action: 'openFile', label: 'Open file', icon: 'open', main: true },
  { id: 'homeExamples', action: 'exampleSongs', label: 'Examples', icon: 'songs' },
  { id: 'homeJam', action: 'jam', label: 'Jam tracks', icon: 'guitar' },
  { id: 'homeTuner', action: 'tunerButton', label: 'Tuner', icon: 'tuner' },
  { id: 'homeLibrary', action: 'library', label: 'My library', icon: 'cloud' },
]
const actions = ACTIONS.filter(({ action }) => action !== 'library' || hasBackend())

const root = ref<HTMLElement | null>(null)
const showAll = ref(false)
const fromMenu = computed(() => layoutModeState.home === 'menu')
const latest = computed(() => recentSongsState.songs[0])
const others = computed(() => recentSongsState.songs.slice(1))
const listed = computed(() => (showAll.value ? others.value : others.value.slice(0, LISTED_AT_FIRST)))

const part = (bars: number) => `${(bars / (latest.value?.bars || 1)) * 100}%`
const colour = ({ colour: c }: RecentSong['sections'][number]) => (c ? `rgb(${c.red}, ${c.green}, ${c.blue})` : undefined)
const about = (song: RecentSong) => [song.artist, song.tracks.join(', ')].filter(Boolean).join(' · ')
const day = (time: number) => dayLabel(time)

function close(): void {
  layoutModeState.home = null
}

function onEscape(): void {
  if (fromMenu.value) close()
}

async function open(song: RecentSong): Promise<void> {
  if (await openRecentSong(song.id)) close()
}

async function remove(song: RecentSong): Promise<void> {
  try {
    const putBack = await forgetRecentSong(song.id)
    showNotification(`Removed "${song.title}" from the list`, 'info', { label: 'Undo', run: () => void putBack() })
  } catch (error) {
    console.error('[recent songs]', error)
    showNotification(`"${song.title}" could not be removed.`, 'error')
  }
}

/** Changes the list doesn't have, e.g. made in the desktop layout just before it closed. */
const draft = shallowRef<AutosaveSnapshot | null>(null)
watch(
  () => recentSongsState.loaded,
  async (loaded) => {
    if (!loaded || layoutModeState.home !== 'start') return
    const found = await getRecoverableDraft().catch(() => null)
    const content = found && decompressGtContent(found.bytes)
    if (!content) return
    const key = songKey(content.split('%%%').slice(0, 6).join('%%%'))
    if (!recentSongsState.songs.some((song) => song.key === key)) draft.value = found
  },
  { immediate: true },
)

function restoreDraft(): void {
  if (draft.value && restoreAutosave(draft.value)) close()
}

onMounted(() => {
  startRecentSongs()
  typedEventBus.on('song-loaded', close)
  if (Settings.songPlaying) playback.togglePlayback()
  root.value?.focus({ preventScroll: true })
})
onBeforeUnmount(() => typedEventBus.off('song-loaded', close))
</script>

<style>
/* What the start screen covers is out of reach for screen readers and the keyboard, too. */
#content:has(> .phone-home) > :is(.phone-top, .entry-content, #practiceDock, .phone-player, .phone-selection, .phone-deck, .phone-modes) {
  visibility: hidden;
}
</style>

<style scoped>
.phone-home {
  position: fixed;
  z-index: 190;
  inset: 0;
  overflow-x: hidden;
  overflow-y: auto;
  overscroll-behavior: contain;
  background: var(--color-surface);
}

.phone-home:focus-visible {
  outline: none;
}

.phone-home__page {
  max-width: 560px;
  margin: 0 auto;
  padding: env(safe-area-inset-top) 16px calc(24px + env(safe-area-inset-bottom));
}

.phone-home__top {
  display: flex;
  align-items: center;
  gap: 10px;
  height: 64px;
}

.phone-home__top h1 {
  flex: 1;
  margin: 0;
  font-size: 22px;
  font-weight: 600;
}

.phone-home__lead {
  margin: 4px 0 20px;
  color: var(--color-text-secondary);
}

.phone-home__latest {
  margin-bottom: 12px;
  padding: 0 12px 12px;
  border-radius: 16px;
  background: var(--color-surface-raised);
}

.phone-ui .phone-home__song,
.phone-ui .phone-home__row {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  text-align: left;
}

.phone-ui .phone-home__song {
  min-height: 92px;
}

.phone-home__song .phone-picture {
  width: 56px;
  height: 68px;
}

.phone-home__song .phone-picture img {
  width: 46px;
  height: 58px;
}

.phone-home__text {
  flex: 1;
  min-width: 0;
}

.phone-home__text > * {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.phone-home__text strong {
  font-weight: 600;
}

.phone-home__song strong {
  font-size: 20px;
  line-height: 1.3;
}

.phone-home__hint {
  color: var(--color-text-secondary);
  font-size: 14px;
  font-weight: 600;
}

.phone-home__about {
  color: var(--color-text-secondary);
  font-size: 14px;
}

/* Two big ones, the others in the row below. */
.phone-home__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.phone-ui .phone-home__actions .phone-tile {
  flex: 1 1 22%;
}

.phone-ui .phone-home__actions .phone-home__main {
  flex: 1 1 40%;
  flex-direction: row;
  gap: 8px;
  min-height: 56px;
  background: var(--color-accent-soft);
  color: var(--color-on-accent-soft);
  font-size: 16px;
  font-weight: 600;
}

.phone-home__recent h2 {
  margin: 24px 0 4px;
  color: var(--color-text-muted);
  font-size: 15px;
  font-weight: 600;
}

.phone-home__recent ul {
  margin: 0;
  padding: 0;
  list-style: none;
}

.phone-home__recent li {
  display: flex;
  align-items: center;
}

.phone-home__recent li + li {
  border-top: 1px solid var(--color-divider);
}

.phone-ui .phone-home__row {
  flex: 1;
  min-height: 60px;
}

.phone-ui .phone-home__row:active {
  background: var(--color-hover);
}

.phone-home__row .phone-picture .app-icon {
  color: var(--gray-700);
}

.phone-home__day {
  flex: none;
}

.phone-ui .phone-home__remove {
  margin-right: -12px;
  color: var(--color-text-muted);
}

.phone-home__note {
  margin: 12px 0 0;
  color: var(--color-text-muted);
  font-size: 13px;
}

/* Held sideways: the start at the left, the songs beside it. */
@media (orientation: landscape) and (max-height: 500px) {
  .phone-home__page {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    column-gap: 24px;
    max-width: none;
    padding-right: calc(16px + env(safe-area-inset-right));
    padding-left: calc(16px + env(safe-area-inset-left));
  }

  .phone-home__top {
    grid-column: 1 / -1;
    height: 52px;
  }

  .phone-home__recent h2 {
    margin-top: 0;
  }
}
</style>
