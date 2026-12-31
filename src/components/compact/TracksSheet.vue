<template>
  <ul id="phoneTracks" ref="listRef" class="phone-tracks">
    <li v-for="track in tracks" :key="track.id" class="phone-track" :class="{ 'is-current': track.id === currentTrackId, 'is-silent': track.silent, 'is-moved': movedTrack === track.id }" :data-track="track.id">
      <button type="button" class="phone-track__grip" :aria-label="`Move ${track.name} (arrow keys, or drag)`" @pointerdown="startMove($event, track.id)" @keydown="onGripKey($event, track.id)">
        <AppIcon name="grip" :size="22" />
      </button>
      <button type="button" class="phone-picture phone-track__picture" tabindex="-1" aria-hidden="true" @click="showTrack(track.id)"><img :src="track.picture" alt="" /></button>
      <div class="phone-track__main">
        <button type="button" class="phone-track__name" :aria-current="track.id === currentTrackId ? 'true' : undefined" @click="showTrack(track.id)">
          <strong>{{ track.name }}</strong> <small>{{ track.tuning }}</small>
        </button>
        <input class="phone-slider" type="range" min="0" max="127" :aria-label="`${track.name}: volume`" :value="track.volume" :style="{ '--fill': `${(track.volume / 127) * 100}%` }" @input="onVolume(track.id, $event)" @change="onVolumeDone(track.id, $event)" />
      </div>
      <button type="button" class="phone-track__flag" :class="{ 'is-muted': track.mute }" :aria-label="`Mute ${track.name}`" :aria-pressed="track.mute" @click="editorCore.togglePlayBackInstrumentFlag(track.id, 'mute')">M</button>
      <button type="button" class="phone-track__flag" :class="{ 'is-solo': track.solo }" :aria-label="`Solo ${track.name}`" :aria-pressed="track.solo" @click="editorCore.togglePlayBackInstrumentFlag(track.id, 'solo')">S</button>
      <div v-if="track.id === currentTrackId" class="phone-track__actions" role="group" :aria-label="track.name">
        <button id="compactTrackSettings" type="button" @click="run(() => openTrackSettings(track.id))">Tuning and settings</button>
        <button id="compactInstrument" type="button" @click="run(() => openChangeInstrument(track.id))">Instrument</button>
        <button id="compactArrange" type="button" @click="run(() => openArrange(track.id))">Arrange for my hands</button>
        <button id="compactWriting" type="button" @click="run(() => openDialog(DIALOGS.WRITING, { trackId: track.id }))">Harmony and bass</button>
        <button id="compactDeleteTrack" type="button" class="is-danger" @click="run(() => requestDeleteTrack(track.id))">Delete</button>
      </div>
    </li>
  </ul>
  <button id="compactAddTrack" type="button" class="phone-wide-button" @click="run(openAddTrack)"><AppIcon name="add" :size="20" />Add track</button>
  <button id="compactMixer" type="button" class="phone-line" @click="run(() => openDialog(DIALOGS.MIXER, {}))">
    <AppIcon name="mixer" :size="22" />
    <span class="phone-line__label">Full mixer<small>Pan, EQ, compressor, master</small></span>
  </button>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import AppIcon from '../AppIcon.vue'
import { instrumentIconSrc } from '../../data/instrumentData'
import { stringNames } from '../../services/arrange/tunings'
import { DIALOGS, openDialog } from '../../services/dialogs/dialogs'
import editorCore from '../../services/editor/editorCore'
import { moveScoreTrack, placeScoreTrack, scoreTrackOrder } from '../../services/editor/sheetViewCommands'
import { previewTrackVolume, setTrackVolume } from '../../services/editor/songSettingsCommands'
import {
  openAddTrack,
  openArrange,
  openChangeInstrument,
  openTrackSettings,
  requestDeleteTrack,
} from '../../services/editor/trackActions'
import { changeTrackWithLoading } from '../../services/editorNavigation'
import { announce } from '../../stores/announcerState'
import { closePhoneSheet } from '../../stores/phoneShellState'
import { songState } from '../../stores/songState'

const currentTrackId = computed(() => songState.currentTrackId)
const anySolo = computed(() => songState.playBackInstrument.some((instrument) => instrument.solo))

const tracks = computed(() => {
  void songState.tracks.length
  return scoreTrackOrder().map((id) => {
    const track = songState.tracks[id]
    const instrument = songState.playBackInstrument[id]
    const drums = instrument?.instrument === 'drums'
    return {
      id,
      name: track?.name || `Track ${id + 1}`,
      tuning: track == null ? '' : drums ? 'Drum kit' : stringNames(track.strings.slice(0, track.numStrings)),
      picture: instrumentIconSrc(instrument?.instrument),
      volume: instrument?.volume ?? 60,
      mute: instrument?.mute === true,
      solo: instrument?.solo === true,
      silent: anySolo.value ? !instrument?.solo : instrument?.mute === true,
    }
  })
})

function showTrack(trackId: number): void {
  if (trackId !== currentTrackId.value) changeTrackWithLoading(trackId, 0, (complete) => complete())
}

/** What opens a dialog closes the sheet first. */
function run(action: () => unknown): void {
  closePhoneSheet()
  void action()
}

// Heard while the thumb moves, one undo step when it is let go.
let volumeBefore: number | null = null
function onVolume(trackId: number, event: Event): void {
  volumeBefore ??= songState.playBackInstrument[trackId]?.volume ?? 60
  previewTrackVolume(trackId, Number((event.target as HTMLInputElement).value))
}
function onVolumeDone(trackId: number, event: Event): void {
  setTrackVolume(trackId, Number((event.target as HTMLInputElement).value), volumeBefore ?? undefined)
  volumeBefore = null
}

// ---- The order (also the score view's, top to bottom) ----

const listRef = ref<HTMLElement | null>(null)
const movedTrack = ref<number | null>(null)

function announcePlace(trackId: number): void {
  const track = tracks.value.findIndex((entry) => entry.id === trackId)
  announce(`${tracks.value[track].name}: place ${track + 1} of ${tracks.value.length}`)
}

function onGripKey(event: KeyboardEvent, trackId: number): void {
  const step = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : null
  if (step == null) return
  event.preventDefault()
  if (moveScoreTrack(trackId, step)) announcePlace(trackId)
}

let stopMove = () => {}
function startMove(event: PointerEvent, trackId: number): void {
  if (event.button !== 0 || tracks.value.length < 2) return
  stopMove()
  movedTrack.value = trackId
  let changed = false
  // The row changes places when the finger passes the middle of its neighbour. Listening on the
  // window: the row is moved in the document while it is dragged, which would end a capture.
  const move = (moved: PointerEvent) => {
    const rows = Array.from(listRef.value?.children ?? [])
    const from = tracks.value.findIndex((track) => track.id === trackId)
    const middle = (index: number) => {
      const rect = rows[index].getBoundingClientRect()
      return rect.top + rect.height / 2
    }
    if (from > 0 && moved.clientY < middle(from - 1)) changed = placeScoreTrack(trackId, from - 1) || changed
    else if (from < rows.length - 1 && moved.clientY > middle(from + 1)) changed = placeScoreTrack(trackId, from + 1) || changed
  }
  stopMove = () => {
    window.removeEventListener('pointermove', move)
    window.removeEventListener('pointerup', stopMove)
    window.removeEventListener('pointercancel', stopMove)
    movedTrack.value = null
    stopMove = () => {}
    if (changed) announcePlace(trackId)
  }
  window.addEventListener('pointermove', move)
  window.addEventListener('pointerup', stopMove)
  window.addEventListener('pointercancel', stopMove)
}
onBeforeUnmount(() => stopMove())
</script>
