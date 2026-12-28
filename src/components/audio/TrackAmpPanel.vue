<template>
    <!-- Rendered at the end of <body>: the sequencer clips its overflow. -->
    <Teleport to="body">
        <div ref="panelRef" class="amp-panel" :class="{ 'is-on': amp.enabled }" role="dialog" :aria-label="`Amp of ${trackName}`" :style="position"
            @keydown.esc.stop="emit('close')">
            <div class="amp-panel__head">
                <span class="amp-panel__title">Amp · {{ trackName }}</span>
                <label class="amp-panel__switch">
                    <input id="trackAmpEnabled" v-model="amp.enabled" type="checkbox" @change="preview" />
                    On
                    <span class="amp-panel__lamp" aria-hidden="true"></span>
                </label>
            </div>
            <div class="amp-panel__knobs">
                <RotaryKnob v-model="amp.drive" ridged label="Drive" :min="0" :max="1" :default-value="defaults.drive"
                    :format="percent" :disabled="!amp.enabled" @update:model-value="preview" />
                <RotaryKnob v-model="amp.tone" ridged label="Tone" :min="0" :max="1" :default-value="defaults.tone"
                    :format="toneText" :disabled="!amp.enabled" @update:model-value="preview" />
                <label class="amp-panel__cabinet">
                    <span>Cabinet</span>
                    <select id="trackAmpCabinet" v-model="amp.cabinet" aria-label="Cabinet" :disabled="!amp.enabled" @change="preview">
                        <option v-for="option in CABINETS" :key="option.value" :value="option.value">{{ option.label }}</option>
                    </select>
                </label>
            </div>
            <!-- the speakers behind the grille cloth; "None (direct)" has no box -->
            <svg class="amp-panel__grille" viewBox="0 0 218 74" aria-hidden="true">
                <g v-for="(speaker, index) in speakers" :key="index">
                    <circle class="amp-panel__rim" :cx="speaker.x" :cy="speaker.y" :r="speaker.r" />
                    <circle class="amp-panel__cone" :cx="speaker.x" :cy="speaker.y" :r="speaker.r * 0.84" />
                    <circle class="amp-panel__dust" :cx="speaker.x" :cy="speaker.y" :r="speaker.r * 0.3" />
                </g>
                <text v-if="speakers.length === 0" x="109" y="41" text-anchor="middle">Straight to the desk</text>
            </svg>
            <p class="amp-panel__hint">{{ hint }}</p>
        </div>
    </Teleport>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import RotaryKnob from './RotaryKnob.vue'
import Song from '../../stores/song'
import { defaultAmp, sampleProgram, soundingProgram, trackAmp } from '../../services/audio/ampModel'
import { previewTrackAmp, setTrackAmp } from '../../services/editor/songSettingsCommands'
import type { AmpCabinet, TrackAmp } from '../../types/song'

/**
 * Amp and cabinet of one track, opened from the sequencer's Amp column. Knobs change the
 * sound live; closing the panel records one undo step.
 */
const props = defineProps<{ trackId: number; trackName: string; anchor: DOMRect }>()
const emit = defineEmits<{ close: [] }>()

const CABINETS: { value: AmpCabinet; label: string }[] = [
    { value: 'large', label: '4×12 closed' },
    { value: 'medium', label: '2×12' },
    { value: 'small', label: '1×12 open' },
    { value: 'none', label: 'None (direct)' },
]

const SPEAKERS: Record<AmpCabinet, { x: number; y: number; r: number }[]> = {
    large: [48, 170].flatMap((x) => [20, 54].map((y) => ({ x, y, r: 16 }))),
    medium: [60, 158].map((x) => ({ x, y: 37, r: 31 })),
    small: [{ x: 109, y: 37, r: 33 }],
    none: [],
}

const before: TrackAmp | null = Song.tracks[props.trackId]?.amp ? { ...Song.tracks[props.trackId].amp! } : null
const program = soundingProgram(props.trackId)
const defaults = defaultAmp(program)
const amp = reactive<TrackAmp>({ ...trackAmp(props.trackId) })
const panelRef = ref<HTMLElement | null>(null)

const PANEL_WIDTH = 240
const position = computed(() => ({
    left: `${Math.max(8, Math.min(props.anchor.left, window.innerWidth - PANEL_WIDTH - 8))}px`,
    // above the button: the sequencer sits at the bottom of the window
    bottom: `${Math.max(8, window.innerHeight - props.anchor.top + 6)}px`,
}))

const speakers = computed(() => SPEAKERS[amp.cabinet])

const hint = computed(() => {
    if (!amp.enabled) return 'Off: the track plays its instrument as it is.'
    return sampleProgram(program, amp) !== program
        ? 'The clean guitar plays through the amp instead of the distorted samples.'
        : 'The instrument plays through the amp.'
})

function percent(value: number): string {
    return `${Math.round(value * 100)}%`
}

function toneText(value: number): string {
    if (value < 0.35) return `Dark ${percent(value)}`
    if (value > 0.65) return `Bright ${percent(value)}`
    return percent(value)
}

function preview(): void {
    previewTrackAmp(props.trackId, { ...amp })
}

function onPointerDown(event: PointerEvent): void {
    const target = event.target as Element
    // the Amp buttons open, switch and close the panel themselves
    if (!panelRef.value?.contains(target) && !target.closest?.('[data-amp-opener]')) emit('close')
}

onMounted(() => {
    document.addEventListener('pointerdown', onPointerDown)
    panelRef.value?.querySelector<HTMLElement>('input')?.focus()
})

onBeforeUnmount(() => {
    document.removeEventListener('pointerdown', onPointerDown)
    // untouched settings stay as they were (a track without its own keeps the program default)
    const start = before ?? defaults
    const changed = (['enabled', 'drive', 'tone', 'cabinet'] as const).some((key) => amp[key] !== start[key])
    if (changed) setTrackAmp(props.trackId, { ...amp }, before)
    else previewTrackAmp(props.trackId, before)
})
</script>

<style scoped>
.amp-panel {
    position: fixed;
    z-index: 1000;
    width: 240px;
    box-sizing: border-box;
    padding: 8px 10px 10px;
    /* An amp in both themes: black tolex, a brass-edged control plate, grille cloth below. */
    border: 1px solid var(--gray-1000);
    border-radius: 10px;
    background:
        radial-gradient(circle at 1px 1px, color-mix(in srgb, var(--gray-0) 9%, transparent) 0.6px, transparent 1px) 0 0 / 4px 4px,
        radial-gradient(circle at 1px 1px, color-mix(in srgb, var(--gray-1000) 55%, transparent) 0.8px, transparent 1.2px) 2px 2px / 4px 4px,
        linear-gradient(to bottom, var(--tolex-800), var(--tolex-900));
    color: var(--ivory-50);
    font-family: var(--font-ui);
    font-size: var(--text-md);
    box-shadow: var(--shadow-popover);
    --ap-knob-track: var(--gray-650);
    --ap-knob-body: var(--gray-850);
    --ap-knob-edge: var(--gray-1000);
    --ap-knob-knurl: var(--gray-600);
    --ap-knob-pointer: var(--ivory-50);
    --ap-accent: var(--brass);
    --ap-muted: var(--ivory-200);
    --ap-text: var(--ivory-50);
}
.amp-panel__head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-bottom: 6px;
}
.amp-panel__title {
    overflow: hidden;
    font-weight: 600;
    text-overflow: ellipsis;
    white-space: nowrap;
}
.amp-panel__switch {
    display: flex;
    align-items: center;
    gap: 4px;
}
.amp-panel__knobs {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 6px;
    padding: 7px 8px 6px;
    border: 1px solid var(--brass);
    border-radius: 4px;
    background: linear-gradient(to bottom, var(--gray-800), var(--gray-900));
    box-shadow: inset 0 1px 0 color-mix(in srgb, var(--gray-0) 14%, transparent), 0 2px 4px color-mix(in srgb, var(--gray-1000) 60%, transparent);
}
/* the jewel lamp next to the switch */
.amp-panel__lamp {
    width: 10px;
    height: 10px;
    margin-left: 4px;
    border: 1px solid var(--steel-600);
    border-radius: 50%;
    background: color-mix(in srgb, var(--lamp) 25%, var(--gray-1000));
}
.is-on .amp-panel__lamp {
    background: radial-gradient(circle at 35% 30%, var(--ivory-50), var(--lamp) 45%, var(--felt));
    box-shadow: 0 0 7px 1px color-mix(in srgb, var(--lamp) 75%, transparent);
}
.amp-panel__grille {
    display: block;
    width: 100%;
    margin-top: 8px;
    border: 1px solid var(--brass);
    border-radius: 4px;
    box-sizing: border-box;
    background:
        repeating-linear-gradient(45deg, transparent 0 2px, color-mix(in srgb, var(--brass) 26%, transparent) 2px 3px),
        repeating-linear-gradient(-45deg, transparent 0 2px, color-mix(in srgb, var(--gray-1000) 60%, transparent) 2px 3px),
        var(--tolex-800);
}
.amp-panel__grille text {
    fill: var(--ivory-50);
    font-size: 11px;
}
.amp-panel__rim {
    fill: color-mix(in srgb, var(--gray-1000) 60%, transparent);
    stroke: color-mix(in srgb, var(--steel-600) 60%, transparent);
}
.amp-panel__cone {
    fill: color-mix(in srgb, var(--gray-1000) 45%, transparent);
    stroke: color-mix(in srgb, var(--gray-1000) 60%, transparent);
}
.amp-panel__dust {
    fill: color-mix(in srgb, var(--steel-600) 30%, transparent);
}
.amp-panel__cabinet {
    display: flex;
    flex-direction: column;
    gap: 4px;
    color: var(--ivory-200);
    font-size: 10px;
    font-weight: 600;
    letter-spacing: 0.06em;
    text-transform: uppercase;
}
.amp-panel__cabinet select {
    max-width: 92px;
    background-color: var(--gray-950);
    color: var(--ivory-50);
    border: 1px solid var(--gray-600);
    border-radius: 3px;
    font-size: var(--text-sm);
    letter-spacing: normal;
    text-transform: none;
}
.amp-panel__hint {
    margin: 6px 0 0;
    color: var(--ivory-200);
    font-size: var(--text-xs);
    line-height: 1.35;
}
</style>
