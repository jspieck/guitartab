<template>
    <BaseModal :modal-id="DIALOGS.GUITAR.id" resize="xy">
        <template #title>Guitar</template>
        <template #title-actions>
            <ScaleOverlayPicker class="guitarScale" :label="scaleOverlay.label.value" />
            <button type="button" class="dockButton" @click="dock" v-hint="'Show the neck under the tab instead'">Dock under the tab</button>
        </template>
        <div id="guitar" class="guitar">
            <!-- Seen from the audience, as before: the nut on the right. -->
            <Fretboard :num-strings="numStrings" :capo="capo" :marks="marks" nut="right" @pick="scaleOverlay.pick" />
        </div>
    </BaseModal>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import BaseModal from './BaseModal.vue';
import Fretboard from './Fretboard.vue';
import ScaleOverlayPicker from './practice/ScaleOverlayPicker.vue';
import { useScaleOverlay } from '../composables/useScaleOverlay';
import { DIALOGS, closeDialog } from '../services/dialogs/dialogs';
import { setDockInstrument } from '../stores/practiceDockState';
import { vHint } from '../composables/vHint';
import { songState } from '../stores/songState';
import { soundingFrets } from '../stores/soundingNotesState';
import type { FretboardMark } from '../utils/fretboard';

const track = computed(() => songState.tracks[songState.currentTrackId]);
const numStrings = computed(() => Math.max(2, track.value?.strings.length ?? 6));
const capo = computed(() => track.value?.capo ?? 0);

// The scale or chord tones (Big win 44) under the sounding notes.
const scaleOverlay = useScaleOverlay();

// `SoundingNote.fret` already counts from the nut, capo included.
const marks = computed<FretboardMark[]>(() => [
    ...scaleOverlay.marks.value,
    ...soundingFrets.value.map((note) => ({ string: note.string, neckFret: note.fret })),
]);

function dock() {
    setDockInstrument('guitar');
    closeDialog(DIALOGS.GUITAR);
}
</script>

<style scoped>
.guitarScale {
    margin-right: 12px;
    font-size: 12px;
    color: var(--color-text-muted);
}

.guitar {
    width: 100%;
    height: 100%;
}
</style>
