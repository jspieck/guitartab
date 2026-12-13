<template>
    <span class="scaleOverlayPicker">
        <label class="scaleOverlayPicker__field">
            <span class="scaleOverlayPicker__show">Show</span>
            <select v-model="scaleOverlayState.kind" class="scaleOverlayPicker__select" aria-label="Scale on the neck">
                <option value="off">no scale</option>
                <option value="scale">key scale</option>
                <option value="pentatonic">pentatonic</option>
                <option value="blues">blues scale</option>
                <option value="arpeggio">chord tones</option>
            </select>
        </label>
        <span v-if="label" class="scaleOverlayPicker__label" aria-live="polite">{{ label }}</span>
    </span>
</template>

<script setup lang="ts">
import { scaleOverlayState } from '../../stores/scaleOverlayState';

/** The overlay's choice and what it shows now ("A minor pentatonic"), for a fretboard's bar. */
defineProps<{ label: string }>();
</script>

<style scoped>
.scaleOverlayPicker {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
}

.scaleOverlayPicker__field {
    display: inline-flex;
    align-items: center;
    gap: 6px;
}

.scaleOverlayPicker__select {
    font: inherit;
    padding: 1px 4px;
    color: var(--color-text);
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    border-radius: 4px;
}

.scaleOverlayPicker__label {
    color: var(--color-text);
    font-weight: 600;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
}

/* Phones: the choice says enough; the bar has no room for the name */
.layout-compact .scaleOverlayPicker__show,
.layout-compact .scaleOverlayPicker__label {
    display: none;
}
</style>
