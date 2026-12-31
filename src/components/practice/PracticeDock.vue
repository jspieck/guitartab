<template>
    <section id="practiceDock" class="practiceDock" :class="`practiceDock--${practiceDockState.instrument}`"
        aria-label="Fretboard and keyboard">
        <div class="practiceDock__bar">
            <div class="practiceDock__switch" role="radiogroup" aria-label="Instrument">
                <button v-for="option in INSTRUMENTS" :key="option.value" type="button" role="radio"
                    :aria-checked="practiceDockState.instrument === option.value"
                    :class="{ 'is-on': practiceDockState.instrument === option.value }"
                    @click="setDockInstrument(option.value)">{{ option.label }}</button>
            </div>
            <label class="practiceDock__ahead">
                <span>Show next</span>
                <select v-model.number="practiceDockState.ahead" aria-label="Next beats shown">
                    <option :value="0">no beats</option>
                    <option :value="1">1 beat</option>
                    <option :value="2">2 beats</option>
                </select>
            </label>
            <ScaleOverlayPicker v-if="practiceDockState.instrument === 'guitar'" :label="scaleOverlay.label.value" />
            <span class="practiceDock__legend" aria-hidden="true">
                <span class="practiceDock__dot"></span> now
                <template v-if="practiceDockState.ahead > 0"><span class="practiceDock__ring"></span> next</template>
            </span>
            <button v-if="layoutModeState.compact && practiceDockState.instrument === 'guitar'" id="practiceDockZoom" type="button"
                class="practiceDock__zoom" :aria-label="`Zoom the neck, now ${zoomLabel}`" @click="stepZoom">{{ zoomLabel }}</button>
            <button type="button" class="practiceDock__close" aria-label="Hide the fretboard and keyboard"
                v-hint="'Hide (Practice options bring it back)'" @click="setDockInstrument('off')">
                <AppIcon name="close" :size="12" />
            </button>
        </div>
        <div v-if="practiceDockState.instrument === 'guitar'" ref="neckRef" class="practiceDock__neck"
            @pointerdown="onNeckDown" @pointermove="onNeckMove" @pointerup="onNeckUp" @pointercancel="onNeckUp">
            <Fretboard :num-strings="numStrings" :capo="capo" :marks="fretMarks" :zoom="zoom" :focus-span="focusSpan" @pick="scaleOverlay.pick" />
        </div>
        <div v-else class="practiceDock__keys">
            <PianoKeyboard :pressed="pressedPitches" :ahead="aheadPitches" list-id="practiceDockKeys" />
        </div>
    </section>
</template>

<script setup lang="ts">
import { computed, nextTick, ref } from 'vue';
import AppIcon from '../AppIcon.vue';
import Fretboard from '../Fretboard.vue';
import PianoKeyboard from '../PianoKeyboard.vue';
import ScaleOverlayPicker from './ScaleOverlayPicker.vue';
import { useScaleOverlay } from '../../composables/useScaleOverlay';
import { vHint } from '../../composables/vHint';
import { layoutModeState } from '../../stores/layoutModeState';
import { songState } from '../../stores/songState';
import { selectionState } from '../../stores/selectionState';
import { playbackTransportState } from '../../stores/playbackTransportState';
import { playbackLoopState } from '../../stores/playbackLoopState';
import { soundingNotes } from '../../stores/soundingNotesState';
import { barVersion } from '../../stores/renderVersionState';
import { clampNeckZoom, practiceDockState, setDockInstrument, type DockInstrument } from '../../stores/practiceDockState';
import { currentLoopInterval } from '../../services/editor/rangeSelection';
import { beatNotes, frettedSpan, upcomingBeats, type BeatPosition, type DockNote, type DockSong } from '../../services/practiceDock';
import { FRETBOARD_FRETS, type FretboardMark } from '../../utils/fretboard';

/**
 * The fretboard or keyboard under the tab (Big win 28): the notes sounding now (playback,
 * MIDI keyboard, piano clicks) or, when stopped, the beat at the cursor; and the next one or
 * two beats as fading rings, on the strings the tab puts them on.
 */
const INSTRUMENTS: { value: DockInstrument; label: string }[] = [
    { value: 'guitar', label: 'Guitar' },
    { value: 'piano', label: 'Piano' },
];

const trackId = computed(() => songState.currentTrackId);
const track = computed(() => songState.tracks[trackId.value]);
const numStrings = computed(() => Math.max(2, track.value?.strings.length ?? 6));
const capo = computed(() => track.value?.capo ?? 0);

const song = computed<DockSong>(() => ({
    measures: songState.measures[trackId.value] ?? [],
    strings: track.value?.strings ?? [],
    capo: capo.value,
}));

/** Where the dock reads from: the beat playing, or the cursor's beat when stopped. */
const position = computed<BeatPosition>(() => playbackTransportState.isPlaying
    ? { blockId: playbackTransportState.blockId, beatId: playbackTransportState.beatId }
    : { blockId: selectionState.cursor.blockId, beatId: selectionState.cursor.beatId });

/** The notes now: what playback sounds, else the cursor's beat; plus live notes either way. */
const nowNotes = computed<DockNote[]>(() => {
    const live = Object.values(soundingNotes.live)
        .filter((note) => note.string >= 0)
        .map((note) => ({ string: note.string, neckFret: note.fret, pitch: note.pitch }));
    if (playbackTransportState.isPlaying) {
        const playing = soundingNotes.playback
            .filter((note) => note != null)
            .map((note) => ({ string: note!.string, neckFret: note!.fret, pitch: note!.pitch }));
        return [...playing, ...live];
    }
    void barVersion(trackId.value, position.value.blockId);
    return [...beatNotes(song.value, songState.currentVoiceId, position.value), ...live];
});

const ahead = computed(() => {
    if (practiceDockState.ahead <= 0) return [];
    void playbackLoopState.active;
    const beats = upcomingBeats(song.value, songState.currentVoiceId, position.value, practiceDockState.ahead,
        currentLoopInterval());
    // edits to those bars show at once
    beats.forEach((beat) => void barVersion(trackId.value, beat.position.blockId));
    return beats.map((beat) => beat.notes);
});

// The scale or chord tones of the moment (Big win 44), under the notes.
const scaleOverlay = useScaleOverlay();

const fretMarks = computed<FretboardMark[]>(() => [
    ...scaleOverlay.marks.value,
    ...nowNotes.value.map((note) => ({ string: note.string, neckFret: note.neckFret })),
    ...ahead.value.flatMap((notes, index) => notes.map((note) => ({ string: note.string, neckFret: note.neckFret, ahead: index + 1 }))),
]);

// Phones: the neck zooms (the button, or two fingers) and follows the hand.
const zoom = computed(() => (layoutModeState.compact ? practiceDockState.neckZoom : 1));
const zoomLabel = computed(() => `${Math.round(zoom.value * 10) / 10}×`);
const focusSpan = computed(() => {
    const withNext = frettedSpan(nowNotes.value, ahead.value[0] ?? []);
    // a jump along the neck doesn't fit the view: then the notes sounding now count
    const fits = withNext != null && withNext[1] - withNext[0] < (FRETBOARD_FRETS / zoom.value) * 0.8;
    return fits ? withNext : (frettedSpan(nowNotes.value) ?? withNext);
});
function stepZoom(): void {
    practiceDockState.neckZoom = zoom.value >= 3 ? 1 : Math.floor(zoom.value) + 1;
}

const neckRef = ref<HTMLElement | null>(null);
const fingers = new Map<number, number>();
let pinch: { distance: number; zoom: number } | null = null;
const spread = () => {
    const [a, b] = [...fingers.values()];
    return { distance: Math.max(20, Math.abs(a - b)), middle: (a + b) / 2 };
};
function onNeckDown(event: PointerEvent): void {
    if (event.pointerType !== 'touch' || !layoutModeState.compact) return;
    fingers.set(event.pointerId, event.clientX);
    if (fingers.size === 2) pinch = { distance: spread().distance, zoom: zoom.value };
}
async function onNeckMove(event: PointerEvent): Promise<void> {
    if (!fingers.has(event.pointerId)) return;
    fingers.set(event.pointerId, event.clientX);
    const board = neckRef.value?.querySelector<HTMLElement>('.fretboard');
    if (pinch == null || board == null) return;
    const { distance, middle } = spread();
    const before = zoom.value;
    practiceDockState.neckZoom = clampNeckZoom((pinch.zoom * distance) / pinch.distance);
    // the fret between the fingers stays there
    const x = middle - board.getBoundingClientRect().left;
    const left = ((board.scrollLeft + x) * zoom.value) / before - x;
    await nextTick();
    board.scrollLeft = left;
}
function onNeckUp(event: PointerEvent): void {
    fingers.delete(event.pointerId);
    if (fingers.size < 2) pinch = null;
}

const pressedPitches = computed(() => new Set([
    ...nowNotes.value.map((note) => note.pitch),
    // live notes without a string (piano clicks) light up on the keys
    ...Object.values(soundingNotes.live).map((note) => note.pitch),
]));
const aheadPitches = computed(() => ahead.value.map((notes) => new Set(notes.map((note) => note.pitch))));
</script>

<style scoped>
.practiceDock {
    flex: 0 0 auto;
    display: flex;
    flex-direction: column;
    background: var(--color-surface-raised);
    border-top: 1px solid var(--color-border);
}

.practiceDock__bar {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 3px 8px;
    font-size: 12px;
    color: var(--color-text-muted);
}

.practiceDock__switch {
    display: inline-flex;
    border: 1px solid var(--color-border);
    border-radius: 6px;
    overflow: hidden;
}

.practiceDock__switch button {
    font: inherit;
    padding: 2px 10px;
    border: 0;
    background: var(--color-surface);
    color: var(--color-text);
    cursor: pointer;
}

.practiceDock__switch button.is-on {
    background: var(--color-accent);
    color: var(--color-on-accent);
}

.practiceDock__ahead {
    display: inline-flex;
    align-items: center;
    gap: 6px;
}

.practiceDock__ahead select {
    font: inherit;
    padding: 1px 4px;
    color: var(--color-text);
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    border-radius: 4px;
}

.practiceDock__legend {
    display: inline-flex;
    align-items: center;
    gap: 4px;
}

.practiceDock__dot,
.practiceDock__ring {
    display: inline-block;
    width: 10px;
    height: 10px;
    border-radius: 50%;
    background: var(--red-300);
}

.practiceDock__ring {
    margin-left: 6px;
    background: transparent;
    box-shadow: inset 0 0 0 2px var(--red-300);
}

.practiceDock--piano .practiceDock__dot {
    background: var(--amber-400);
}

.practiceDock--piano .practiceDock__ring {
    background: transparent;
    box-shadow: inset 0 0 0 2px var(--amber-500);
}

.practiceDock__close {
    margin-left: auto;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 24px;
    height: 24px;
    padding: 0;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: var(--color-text-muted);
    cursor: pointer;
}

.practiceDock__close:hover {
    background: var(--color-hover);
}

.practiceDock__neck {
    height: 120px;
}

.practiceDock__keys {
    height: 84px;
    overflow-x: auto;
    overflow-y: hidden;
}

.practiceDock__keys :deep(.piano) {
    min-width: 1064px;
}

.practiceDock__keys :deep(.piano ul) {
    margin: 0;
    padding: 0;
    height: 84px;
}

/* The keys fill the dock at every window size (guitarTab.scss shrinks them in small windows). */
#content .practiceDock__keys :deep(.piano ul) {
    height: 84px;
}

.practiceDock__keys :deep(.piano ul li) {
    width: 1.786%;
}

.practiceDock__keys :deep(.piano ul li .key) {
    height: 100%;
}

.practiceDock__keys :deep(.piano ul li .upper-key) {
    height: 67.5%;
}

/* Phones: a lower neck, the keys scroll sideways */
.layout-compact .practiceDock__neck {
    height: 96px;
}

/* two fingers are ours, one scrolls the zoomed neck (Fretboard.vue) */
.layout-compact .practiceDock__neck {
    touch-action: pan-x;
}

.layout-compact .practiceDock__bar {
    gap: 4px;
    font-size: 13px;
}

.layout-compact .practiceDock__switch button {
    padding: 2px 6px;
}

/* fingers need more than the desktop's 24 px; the two pickers share what is left */
.layout-compact .practiceDock__bar :is(button, select),
.layout-compact .practiceDock__bar :deep(select) {
    min-height: 44px;
}

.layout-compact .practiceDock__ahead,
.layout-compact .practiceDock__bar :deep(.scaleOverlayPicker),
.layout-compact .practiceDock__bar :deep(.scaleOverlayPicker__field) {
    flex: 1 1 0;
    min-width: 0;
}

.layout-compact .practiceDock__bar select,
.layout-compact .practiceDock__bar :deep(select) {
    width: 100%;
    min-width: 0;
}

.practiceDock__zoom {
    flex: none;
    min-width: 44px;
    padding: 0 6px;
    border: 1px solid var(--color-border);
    border-radius: 6px;
    background: var(--color-surface);
    color: var(--color-text);
    font: inherit;
    font-variant-numeric: tabular-nums;
}

.layout-compact .practiceDock__close {
    flex: none;
    width: 44px;
}

/* Held sideways every pixel of height is the tab's. */
@media (orientation: landscape) and (max-height: 500px) {
    .layout-compact .practiceDock__bar :is(button, select),
    .layout-compact .practiceDock__bar :deep(select) {
        min-height: 36px;
    }
}

.layout-compact .practiceDock__legend {
    display: none;
}

.layout-compact .practiceDock__ahead > span {
    display: none;
}
</style>
