<template>
  <!-- Over the tab's lower edge, so the tab keeps its height. -->
  <section class="phone-selection phone-ui" :aria-label="mode ? 'Selected notes' : undefined">
    <div v-if="mode" id="phoneSelectionBar" class="phone-selection__bar" role="toolbar" :aria-label="mode === 'paste' ? 'Paste' : 'Selection'">
      <button
        v-for="key in keys"
        :key="key.id"
        type="button"
        class="phone-selection__key"
        :class="{ 'is-danger': key.danger }"
        :data-selection="key.id"
        :aria-label="key.name"
        @click="key.run"
      >
        <svg viewBox="0 0 24 24" aria-hidden="true"><path :d="key.path" /></svg>
        {{ key.label }}
      </button>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { clearRange, currentLoopInterval } from '../../services/editor/rangeSelection'
import { toolbarAction } from '../../services/editor/toolbarActions'
import playback from '../../services/playback'
import Song from '../../stores/song'
import { editorScopeState } from '../../stores/editorScopeState'
import { setPhoneMode } from '../../stores/layoutModeState'
import { playbackLoopState } from '../../stores/playbackLoopState'
import { playbackTransportState } from '../../stores/playbackTransportState'
import { touchPadState } from '../../stores/touchPadState'

interface SelectionKey {
  id: string
  label: string
  /** Said instead of the label. */
  name?: string
  path: string
  danger?: boolean
  run: () => void
}

const transposing = ref(false)

/** A finished selection on the shown track; without one, what was copied can be pasted. */
const mode = computed<'range' | 'transpose' | 'paste' | null>(() => {
  if (playbackLoopState.active && playbackLoopState.trackId === editorScopeState.currentTrackId)
    return transposing.value ? 'transpose' : 'range'
  return touchPadState.pasting ? 'paste' : null
})
watch(
  () => playbackLoopState.active,
  () => (transposing.value = false),
)

const ICONS = {
  close: 'M6 6l12 12M18 6 6 18',
  copy: 'M9 9h11v11H9zM15 9V4H4v11h5',
  cut: 'M8.5 8.5 20 19M8.5 15.5 20 5M6 9a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM6 20a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  paste: 'M9 5H6v16h12V5h-3M9 3h6v4H9zM12 11v6M9.5 14.5 12 17l2.5-2.5',
  pasteBars: 'M4 5v14M20 5v14M12 8v8M8 12h8',
  trash: 'M4.5 7h15M10 7V5h4v2M6.5 7l1 13h9l1-13M10 11v5M14 11v5',
  transpose: 'M8 20V4M4 8l4-4 4 4M16 4v16M12 16l4 4 4-4',
  play: 'M7 5l12 7-12 7z',
  up: 'm6 14 6-6 6 6',
  down: 'm6 10 6 6 6-6',
  upFar: 'm6 12 6-6 6 6M6 18l6-6 6 6',
  downFar: 'm6 6 6 6 6-6M6 12l6 6 6-6',
}

function action(id: string, look: Omit<SelectionKey, 'id' | 'run'>, after?: () => void): SelectionKey {
  return {
    id,
    ...look,
    run: () => {
      toolbarAction(id).run()
      after?.()
    },
  }
}
const offerPaste = () => {
  touchPadState.pasting = true
}
const paste = action('pasteRange', { label: 'Paste', path: ICONS.paste })

const RANGE_KEYS: SelectionKey[] = [
  { id: 'clear', label: 'Clear', name: 'Clear selection', path: ICONS.close, run: () => clearRange() },
  action('copyRange', { label: 'Copy', path: ICONS.copy }, offerPaste),
  action('cutRange', { label: 'Cut', path: ICONS.cut }, offerPaste),
  paste,
  action('deleteNote', { label: 'Delete', name: 'Delete notes', path: ICONS.trash, danger: true }),
  { id: 'transpose', label: 'Shift', name: 'Shift pitch: transpose', path: ICONS.transpose, run: () => (transposing.value = true) },
  { id: 'loop', label: 'Loop', name: 'Loop: play the selection', path: ICONS.play, run: playSelection },
]
const TRANSPOSE_KEYS: SelectionKey[] = [
  { id: 'back', label: 'Back', path: 'm14 6-6 6 6 6', run: () => (transposing.value = false) },
  action('octaveDown', { label: '−12', name: '−12, down an octave', path: ICONS.downFar }),
  action('transposeDown', { label: '−1', name: '−1, down a semitone', path: ICONS.down }),
  action('transposeUp', { label: '+1', name: '+1, up a semitone', path: ICONS.up }),
  action('octaveUp', { label: '+12', name: '+12, up an octave', path: ICONS.upFar }),
]
const PASTE_KEYS: SelectionKey[] = [
  { id: 'close', label: 'Close', path: ICONS.close, run: () => (touchPadState.pasting = false) },
  { ...paste, label: 'Paste here' },
  action('pasteAsBars', { label: 'As new bars', name: 'As new bars, paste before this bar', path: ICONS.pasteBars }),
]

const keys = computed(() => {
  if (mode.value === 'range') {
    // Nothing to paste yet: no dead key.
    return RANGE_KEYS.filter((key) => key !== paste || touchPadState.pasting)
  }
  return mode.value === 'transpose' ? TRANSPOSE_KEYS : PASTE_KEYS
})

/** The selection is the loop already: play it from its start, with the player's controls. */
function playSelection(): void {
  setPhoneMode('play')
  const loop = currentLoopInterval()
  if (loop) playback.jumpToBeat(loop.trackId, loop.startBlock, Song.currentVoiceId, loop.startBeat)
  if (!playbackTransportState.isPlaying) playback.togglePlayback()
}

onBeforeUnmount(() => {
  touchPadState.pasting = false
})
</script>
