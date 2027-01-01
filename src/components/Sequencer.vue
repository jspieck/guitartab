<template>
    <div id="sequencerBar">
        <!-- Drag the top edge to make the sequencer taller or shorter (double-click: default height). -->
        <div v-if="!sequencerMinimized" class="seqResizeHandle" role="separator" aria-orientation="horizontal"
            aria-label="Sequencer height" tabindex="0" :aria-valuenow="sequencerHeight" :aria-valuemin="SEQUENCER_MIN_HEIGHT"
            :aria-valuemax="maxSequencerHeight()" v-hint="'Drag to resize the sequencer · double-click for the default height'"
            @pointerdown="startResize" @dblclick="resetSequencerHeight" @keydown="resizeWithKeys"></div>
        <div id="sequencerWrapper" :class="{ minimized: sequencerMinimized }"
            :style="{ '--sequencer-body-max-height': sequencerHeight + 'px' }">
            <div id="sequencerSideBar">
                <div class="seqHeader">
                    <button id="sequencerToggle" type="button" class="seq-icon-button seqHeader__toggle"
                        aria-label="Collapse or expand the sequencer" v-hint="sequencerMinimized ? 'Show the sequencer' : 'Collapse the sequencer'"
                        @click="toggleSequencerWrapperMinimize">
                        <AppIcon :name="sequencerMinimized ? 'chevron-up' : 'chevron-down'" />
                    </button>
                    <span class="seqHeader__title unselectable">Sequencer</span>
                    <!-- The buttons sit right after the title: at the right edge they moved away from the
                         mouse whenever FX made the column wider. -->
                    <!-- Adds pan, reverb, chorus and the Amp/EQ/Comp inserts as columns of the same row. -->
                    <button id="sequencerEffects" type="button" class="seqHeaderBtn seqHeaderBtn--text" :aria-pressed="showEffects"
                        aria-label="FX: show pan, reverb, chorus and the inserts in the track rows"
                        v-hint="showEffects ? 'Hide pan, reverb, chorus and Amp/EQ/Comp' : 'Show pan, reverb, chorus and Amp/EQ/Comp'"
                        @click="toggleEffects">
                        FX
                    </button>
                    <button id="sequencerAddInstrument" type="button" class="seqHeaderBtn" v-hint="'Add an instrument (a new track)'"
                        aria-label="Add track" @click="openAddTrack">
                        <AppIcon name="add" />
                    </button>
                    <button id="sequencerMixerOpen" type="button" class="seqHeaderBtn" v-hint="'Mixer: channel strips for every track'"
                        aria-label="Open the mixer" :aria-pressed="mixerOpen" @click="toggleDialog(DIALOGS.MIXER, {})">
                        <AppIcon name="mixer" />
                    </button>
                    <span class="seqHeader__spacer"></span>
                </div>
                <div id="sequencerMenuBody" ref="sequencerMenuBodyRef" :class="{ 'seqGrid--fx': showEffects }"
                    :style="{ '--sequencer-scrollbar-gap': scrollbarGap + 'px' }" @wheel="forwardMenuWheel">
                    <!-- One grid for the master and every track (rows are subgrids), so each column lines
                         up: stripe, icon, name (as wide as the longest name), M/S, volume, [sends, inserts], menu. -->
                    <div id="masterRowMenu" class="seqRow seqRow--master disable-select">
                        <span class="seqRow__stripe"></span>
                        <span class="seqRow__iconBtn seqRow__masterIcon"><AppIcon id="labelImgMaster" name="speaker" :size="18" /></span>
                        <span id="instrumentLabelMaster" class="seqRow__name">Master</span>
                        <span></span>
                        <Fader :fader-id="0" ref="masterFaderRef" label="Master volume" v-hint="'Master volume'" />
                        <template v-if="showEffects">
                            <!-- the master has no sends: their column titles sit here, over the knobs -->
                            <div class="seqRow__sends seqRow__sendTitles" aria-hidden="true">
                                <span class="seqSend">Pan</span><span class="seqSend">Rev</span><span class="seqSend">Cho</span>
                            </div>
                            <div class="seqRow__inserts">
                                <button id="masterEq" type="button" class="seqFx" :class="{ fxActive: eqActive }" :aria-pressed="eqActive"
                                    aria-label="EQ: master equalizer"
                                    v-hint="`Master equalizer: shape the tone of the whole song${eqActive ? '' : ' (flat)'}`"
                                    @click="toggleInsertPanel(DIALOGS.EQUALIZER, null)">EQ</button>
                                <button id="masterComp" type="button" class="seqFx" :class="{ fxActive: compressorActive }" :aria-pressed="compressorActive"
                                    aria-label="Comp: master compressor"
                                    v-hint="`Master compressor: even out loud and quiet parts${compressorActive ? '' : ' (bypassed)'}`"
                                    @click="toggleInsertPanel(DIALOGS.COMPRESSOR, null)">Comp</button>
                            </div>
                        </template>
                        <span class="seqRow__menu"></span>
                    </div>
                    <RecordingRow v-if="recordingLink.current" :link="recordingLink.current" :show-effects="showEffects" />
                    <div v-for="(track, trackId) in reactiveSongData.tracks" :key="trackId" class="seqRow disable-select"
                        :class="{ 'seqRow--active': activeInstrumentIndex === trackId }" @click="handleRowClick($event, trackId)">
                        <span class="seqRow__stripe" :style="{ background: trackColor(trackId) }"></span>
                        <button :id="`labelImg${trackId}`" type="button" class="seqRow__iconBtn"
                            :aria-label="`Change the instrument of ${instrumentLabelName[trackId]}`"
                            v-hint="`Change the instrument of ${instrumentLabelName[trackId]}`"
                            @click="openChangeInstrument(trackId)">
                            <img class="seqRow__icon" alt="" :src="instrumentIconSrc(reactiveSongData.playBackInstrument[trackId]?.instrument)" />
                        </button>
                        <button :id="`instrumentLabel${trackId}`" type="button"
                            :class="['seqRow__name', 'instrumentLabel', { activeInstrument: activeInstrumentIndex === trackId }]"
                            :aria-current="activeInstrumentIndex === trackId ? 'true' : undefined"
                            v-hint="`Edit ${instrumentLabelName[trackId]} in the tab`"
                            @click="handleTrackLabelClick(trackId)">{{ instrumentLabelName[trackId] }}</button>
                        <!-- streamed SoundFont (Big win 32): this track's instrument is still on its way -->
                        <span v-if="soundLoading(trackId)" class="soundLoadingBadge" role="status"
                            :id="`soundLoading${trackId}`">Loading sound…</span>
                        <div class="seqRow__ms">
                            <button type="button" class="muteBtn" v-hint="`Mute ${instrumentLabelName[trackId]}`"
                                :aria-label="`Mute ${instrumentLabelName[trackId]}`" :aria-pressed="!!reactiveSongData.playBackInstrument[trackId]?.mute"
                                @click="toggleTrackFlag(trackId, 'mute')">
                                <span :class="['muteBtnCircle', { muted: reactiveSongData.playBackInstrument[trackId]?.mute }]">M</span>
                            </button>
                            <button type="button" class="soloBtn" v-hint="`Solo ${instrumentLabelName[trackId]}: play only the soloed tracks`"
                                :aria-label="`Solo ${instrumentLabelName[trackId]}`" :aria-pressed="!!reactiveSongData.playBackInstrument[trackId]?.solo"
                                @click="toggleTrackFlag(trackId, 'solo')">
                                <span :class="['muteBtnCircle', { muted: reactiveSongData.playBackInstrument[trackId]?.solo }]">S</span>
                            </button>
                        </div>
                        <!-- Fader ids: 0 is the master, tracks count from 1. -->
                        <Fader :fader-id="trackId + 1" :label="`${instrumentLabelName[trackId]} volume`" :ref="(el: any) => { if (el) setFaderRef(el); }"
                            v-hint="`${instrumentLabelName[trackId]} volume: ${formatAmount(reactiveSongData.playBackInstrument[trackId]?.volume ?? 0)}`"/>
                        <!-- Effect columns: sends (pan, reverb, chorus; titled in the master row) and the
                             inserts (lit while the effect changes the sound; a click opens its panel). -->
                        <template v-if="showEffects">
                        <div class="seqRow__sends">
                            <span class="seqSend">
                                <RotaryKnob class="seqKnob" :size="20" :show-value="false"
                                    :model-value="reactiveSongData.playBackInstrument[trackId]?.balance ?? 64" :min="0" :max="127"
                                    bipolar :default-value="64" :format="formatPan" :aria-label="`${instrumentLabelName[trackId]} pan`"
                                    v-hint="`${instrumentLabelName[trackId]} pan: ${formatPan(reactiveSongData.playBackInstrument[trackId]?.balance ?? 64)}${KNOB_HELP}`"
                                    @update:model-value="panKnobRotate($event, trackId)" />
                            </span>
                            <span class="seqSend">
                                <RotaryKnob class="seqKnob" :size="20" :show-value="false"
                                    :model-value="reactiveSongData.playBackInstrument[trackId]?.reverb ?? 0" :min="0" :max="127"
                                    :default-value="0" :format="formatAmount" :aria-label="`${instrumentLabelName[trackId]} reverb`"
                                    v-hint="`${instrumentLabelName[trackId]} reverb (room): ${formatAmount(reactiveSongData.playBackInstrument[trackId]?.reverb ?? 0)}${KNOB_HELP}`"
                                    @update:model-value="reverbKnobRotate($event, trackId)" />
                            </span>
                            <span class="seqSend">
                                <RotaryKnob class="seqKnob" :size="20" :show-value="false"
                                    :model-value="reactiveSongData.playBackInstrument[trackId]?.chorus ?? 0" :min="0" :max="127"
                                    :default-value="0" :format="formatAmount" :aria-label="`${instrumentLabelName[trackId]} chorus`"
                                    v-hint="`${instrumentLabelName[trackId]} chorus (shimmer): ${formatAmount(reactiveSongData.playBackInstrument[trackId]?.chorus ?? 0)}${KNOB_HELP}`"
                                    @update:model-value="chorusKnobRotate($event, trackId)" />
                            </span>
                        </div>
                            <div class="seqRow__inserts">
                                <button :id="`trackAmp_${trackId}`" type="button" class="seqFx" data-amp-opener
                                    :class="{ fxActive: ampOn(trackId) }" :aria-pressed="ampOn(trackId)"
                                    :aria-label="`Amp of ${instrumentLabelName[trackId]}`"
                                    v-hint="`${instrumentLabelName[trackId]} amp: ${ampOn(trackId) ? 'on' : 'off'} · click for drive, tone and cabinet`"
                                    @click="openAmpPanel($event, trackId)">Amp</button>
                                <button :id="`trackEq_${trackId}`" type="button" class="seqFx" :class="{ fxActive: eqOn(trackId) }"
                                    :aria-pressed="eqOn(trackId)" :aria-label="`EQ: equalizer of ${instrumentLabelName[trackId]}`"
                                    v-hint="`${instrumentLabelName[trackId]} equalizer${eqOn(trackId) ? '' : ' (flat)'}`"
                                    @click="toggleInsertPanel(DIALOGS.EQUALIZER, trackId)">EQ</button>
                                <button :id="`trackComp_${trackId}`" type="button" class="seqFx" :class="{ fxActive: compOn(trackId) }"
                                    :aria-pressed="compOn(trackId)" :aria-label="`Comp: compressor of ${instrumentLabelName[trackId]}`"
                                    v-hint="`${instrumentLabelName[trackId]} compressor${compOn(trackId) ? '' : ' (off)'}`"
                                    @click="toggleInsertPanel(DIALOGS.COMPRESSOR, trackId)">Comp</button>
                            </div>
                        </template>
                        <!-- settings, instrument and delete, in a menu (TrackRowMenu) -->
                        <button :id="`instrumentChange_${trackId}`" type="button" class="seqRow__menu instrumentChange seq-icon-button"
                            :aria-label="`${instrumentLabelName[trackId]} track menu`" aria-haspopup="menu"
                            :aria-expanded="trackMenu?.trackId === trackId"
                            v-hint="`Track settings, instrument or delete ${instrumentLabelName[trackId]}`"
                            @click="toggleTrackMenu($event, trackId)"><AppIcon name="more" /></button>
                    </div>
                </div>
                <TrackAmpPanel v-if="ampPanel" :key="ampPanel.trackId" :track-id="ampPanel.trackId"
                    :track-name="instrumentLabelName[ampPanel.trackId]" :anchor="ampPanel.anchor" @close="closeAmpPanel" />
                <TrackRowMenu v-if="trackMenu" :key="trackMenu.trackId" :track-id="trackMenu.trackId"
                    :track-name="instrumentLabelName[trackMenu.trackId]" :anchor="trackMenu.anchor" @close="trackMenu = null" />
            </div>
            <div id="composition">
                <div id="sequencerMain">
                    <div id="sequencerMainHeader" ref="sequencerMainHeaderRef"
                        :style="{ '--sequencer-vscrollbar-gap': verticalScrollbarGap + 'px' }">
                        <div class="sequencerOneBlock"
                            @click="sequencerClick($event, reactiveSongData.currentTrackId, reactiveSongData.currentVoiceId)"
                            @mousedown="sequencerMouseDown" @mouseup="sequencerMouseUp" @mousemove="sequencerMouseMove">
                            <span v-for="blockId in numBlocks" :key="blockId" class="beat beatNumber">
                                {{ blockId - 1 }}
                            </span>
                        </div>
                        <span id="indicatorCellHeader" :style="{ left: indicatorLeft + 'px' }"></span>
                        <SequenceMarker v-if="hasIntervalSelection" :block-start="blockIntervalStart" :block-end="blockIntervalEnd" :height="30" />
                    </div>
                    <div id="sequencerMainBody" ref="sequencerMainBodyRef" @scroll="sequencerScrollEvent">
                        <div id="masterRowMain" class="sequencerOneBlock"
                            @click="sequencerClick($event, reactiveSongData.currentTrackId, reactiveSongData.currentVoiceId)"
                            @mousedown="sequencerMouseDown" @mouseup="sequencerMouseUp" @mousemove="sequencerMouseMove">
                            <div v-for="blockId in numBlocks" :key="blockId"
                                :id="`sequenceMaster_${blockId - 1}`" class="beat masterBeat">
                                <!-- Labels start at their bar; one that would stick out past the last bar is moved
                                     left just enough to show in full (fitMarkerLabels). -->
                                <!-- A marker loops its section (up to the next marker) when clicked. -->
                                <button v-if="reactiveSongData.measureMeta[blockId - 1]?.marker" type="button" class="beatText"
                                    :class="{ 'beatText--looped': sectionLooped(blockId - 1) }"
                                    :data-block="blockId - 1"
                                    :aria-pressed="sectionLooped(blockId - 1)"
                                    :title="`Loop ${reactiveSongData.measureMeta[blockId - 1].marker?.text}`"
                                    @mousedown.stop @mouseup.stop @click.stop="toggleSectionLoop(blockId - 1)">{{
                                    reactiveSongData.measureMeta[blockId - 1].marker?.text }}</button>
                            </div>
                        </div>
                        <div v-if="recordingLink.current" id="recordingRowMain" class="sequencerOneBlock seqGridRow"
                            @click="sequencerClick($event, reactiveSongData.currentTrackId, reactiveSongData.currentVoiceId)"
                            @mousedown="sequencerMouseDown" @mouseup="sequencerMouseUp" @mousemove="sequencerMouseMove">
                            <RecordingRowWave :link="recordingLink.current" :bars="numBlocks" :bar-width="SEQUENCER_BLOCK_WIDTH" :height="rowHeight" />
                        </div>
                        <template v-for="(track, trackId) in reactiveSongData.tracks" :key="trackId">
                            <div class="sequencerOneBlock seqGridRow" @click="sequencerClick($event, trackId, reactiveSongData.currentVoiceId)"
                                @mousedown="sequencerMouseDown" @mouseup="sequencerMouseUp" @mousemove="sequencerMouseMove">
                                <span v-for="blockId in numBlocks" :key="blockId"
                                    :id="`sequence_${trackId}_${blockId - 1}`" class="beat"
                                    :style="beatStyle(trackId, blockId - 1)"></span>
                            </div>
                        </template>
                        <span id="indicator" :style="{ height: indicatorLineHeight + 'px', left: indicatorLeft + 'px' }"></span>
                        <span id="indicatorCell" :style="{ left: indicatorLeft + 'px', top: indicatorCellTop + 'px' }"></span>
                        <SequenceMarker v-if="hasIntervalSelection" :block-start="blockIntervalStart" :block-end="blockIntervalEnd" :height="reactiveSongData.tracks.length * rowHeight + tracksTop" />
                    </div>
                </div>
            </div>
        </div>
    </div>
</template>

<script setup lang="ts">
import { instrumentIconSrc } from '../data/instrumentData';
import { computed, defineAsyncComponent, ref, onMounted, onUpdated, onBeforeUnmount, watch, nextTick } from 'vue';
import fastdom from '../utils/frameTasks';
import Settings, { DEFAULT_SEQUENCER_HEIGHT } from '../stores/settingsState';
import { audioGraph } from '../services/audio/audioGraph';
import { applyRangeAsLoop, clearRange, startRange, extendRange } from '../services/editor/rangeSelection';
import playback from '../services/playback';
import { typedEventBus } from '../utils/typedEventBus';
import {
    DIALOGS, closeDialog, isDialogOpen, loadDialogHandlers, openDialog, toggleDialog, type DialogDefinition,
} from '../services/dialogs/dialogs';
import type { PlainModalHandler } from '../services/dialogs/baseModalHandler';
import { masterEqualizer } from '../services/audio/masterEqualizer';
import { masterCompressor } from '../services/audio/masterCompressor';
import editorCore from '../services/editor/editorCore';
import RotaryKnob from './audio/RotaryKnob.vue';
import { trackAmp } from '../services/audio/ampModel';
import { trackCompressorActive, trackEqActive } from '../services/audio/trackInserts';
import SequenceMarker from './SequenceMarker.vue';
import Fader from './Fader.vue';
import { openAddTrack, openChangeInstrument } from '../services/editor/trackActions';
import { registerMeterCanvas, sequencerState, setSequencerIndicator, setSequencerRange } from '../stores/sequencerState';
import { recordingLink } from '../stores/recordingState';
import { useSongData } from '../composables/useSongData';
import { changeTrackWithLoading, focusEditorPosition } from '../services/editorNavigation';
import AppIcon from './AppIcon.vue';
import { vHint } from '../composables/vHint';
import { isSectionLooped, toggleSectionLoop } from '../services/sectionLoops';
import { playbackLoopState } from '../stores/playbackLoopState';
import { sectionAt } from '../utils/markerSections';
import { isPresetLoading, soundFontState } from '../stores/soundFontState';
import { trackPresetKey } from '../services/audio/samplePlayer';

// On demand: opened from the Amp column; it kept 6 KB in the startup set.
const TrackAmpPanel = defineAsyncComponent(() => import('./audio/TrackAmpPanel.vue'));
// The song's linked recording (Big win 27), only for songs that have one.
const RecordingRow = defineAsyncComponent(() => import('./practice/RecordingRow.vue'));
const RecordingRowWave = defineAsyncComponent(() => import('./practice/RecordingRowWave.vue'));
// Opened by a click, so not part of the startup set.
const TrackRowMenu = defineAsyncComponent(() => import('./TrackRowMenu.vue'));

/** A track whose SoundFont preset is still loading (streamed; reads the reactive state). */
function soundLoading(trackId: number): boolean {
    if (!soundFontState.streaming && soundFontState.status !== 'loading') return false;
    void songDataVersion.value;
    return isPresetLoading(trackPresetKey(trackId));
}

/** Whether the marker at `blockId` is the section being looped (reads the reactive loop state). */
function sectionLooped(blockId: number): boolean {
    void playbackLoopState.active;
    const section = sectionAt(reactiveSongData.measureMeta, blockId);
    return section != null && isSectionLooped(section.startBlock, section.endBlock);
}

const { reactiveSongData, syncSongData, songDataVersion } = useSongData();

const colorPalette = ['#F8B195', '#F67280', '#C06C84', '#6C5B7B', '#355C7D', '#99B898', '#FECEAB', '#FF847C', '#E84A5F', '#2A363B'];
const SEQUENCER_BLOCK_WIDTH = 30;
/** Every row (bar numbers, master, tracks) is one block high. */
const rowHeight = SEQUENCER_BLOCK_WIDTH;
/** Where the track rows start: under the master and, if there is one, the recording. */
const tracksTop = computed(() => SEQUENCER_BLOCK_WIDTH + (recordingLink.current ? rowHeight : 0));
const KNOB_HELP = ' · drag up/down or scroll to change, double-click to reset';

let sequencerMouseDownClientX = 0;
let sequencerClickDown = false;
let sequencerIntervalSet = false;
const masterFaderRef = ref<InstanceType<typeof Fader> | null>(null);

/** Pan, reverb, chorus and the inserts as extra columns of the rows (persisted setting). */
const showEffects = computed(() => Settings.sequencerShowEffects);
const mixerOpen = computed(() => isDialogOpen(DIALOGS.MIXER.id));

function toggleEffects() {
    Settings.sequencerShowEffects = !Settings.sequencerShowEffects;
}

// Height of the scrolling part (master and track rows), dragged at the top edge; persisted.
const SEQUENCER_MIN_HEIGHT = 2 * SEQUENCER_BLOCK_WIDTH;
const sequencerHeight = computed(() => Math.min(maxSequencerHeight(), Math.max(SEQUENCER_MIN_HEIGHT, Settings.sequencerHeight)));

/** At most 60 % of the window, so the tab always keeps some room. */
function maxSequencerHeight(): number {
    return Math.max(SEQUENCER_MIN_HEIGHT, Math.round(window.innerHeight * 0.6));
}

function setSequencerHeight(height: number) {
    Settings.sequencerHeight = Math.round(Math.min(maxSequencerHeight(), Math.max(SEQUENCER_MIN_HEIGHT, height)));
}

function startResize(event: PointerEvent) {
    if (event.button !== 0) return;
    const handle = event.currentTarget as HTMLElement;
    const startY = event.clientY;
    // Start from the height actually shown: with few tracks the rows are shorter than the stored
    // height, and the drag would otherwise do nothing until it had used up the difference.
    const startHeight = Math.min(sequencerHeight.value, renderedBodyHeight() || sequencerHeight.value);
    handle.setPointerCapture(event.pointerId);
    event.preventDefault();
    // The handle is on the top edge: dragging up makes the sequencer taller.
    const move = (e: PointerEvent) => setSequencerHeight(startHeight + startY - e.clientY);
    const end = () => {
        handle.removeEventListener('pointermove', move);
        handle.removeEventListener('pointerup', end);
        handle.removeEventListener('pointercancel', end);
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', end);
    handle.addEventListener('pointercancel', end);
}

/** Height of the scrolling rows as drawn (the taller of the track column and the bar grid). */
function renderedBodyHeight(): number {
    const menu = document.getElementById('sequencerMenuBody');
    const grid = document.getElementById('sequencerMainBody');
    return Math.max(menu?.offsetHeight ?? 0, grid?.offsetHeight ?? 0);
}

function resizeWithKeys(event: KeyboardEvent) {
    const step = event.key === 'ArrowUp' ? rowHeight : event.key === 'ArrowDown' ? -rowHeight : 0;
    if (step === 0) return;
    event.preventDefault();
    setSequencerHeight(Math.min(sequencerHeight.value, renderedBodyHeight() || sequencerHeight.value) + step);
}

function resetSequencerHeight() {
    Settings.sequencerHeight = DEFAULT_SEQUENCER_HEIGHT;
}

/**
 * The EQ/Comp buttons of the master (trackId null) and the track rows. The panels are shared
 * with the mixer's channel strips: one open on another channel switches instead of closing.
 */
async function toggleInsertPanel(dialog: DialogDefinition, trackId: number | null) {
    const { getDialogHandler } = await loadDialogHandlers();
    const params = getDialogHandler<PlainModalHandler<{ trackId?: number | null }>>(dialog.id).params.value;
    if (isDialogOpen(dialog.id) && (params?.trackId ?? null) === trackId) closeDialog(dialog);
    else await openDialog(dialog, { trackId });
}
const eqActive = computed(() => !masterEqualizer.isFlat());
const compressorActive = computed(() => !masterCompressor.bypass.value);
// Song.tracks is reactive, so these follow undo, imports and the panels.
const eqOn = (trackId: number) => reactiveSongData.tracks[trackId] != null && trackEqActive(trackId);
const compOn = (trackId: number) => reactiveSongData.tracks[trackId] != null && trackCompressorActive(trackId);
const sequencerMinimized = ref(false);
const blockIntervalStart = computed(() => sequencerState.rangeStart);
const blockIntervalEnd = computed(() => sequencerState.rangeEnd);
// The indicator is drawn from the store only, so it follows added/removed tracks, row height
// changes and song loads (a local copy of its position used to go stale and vanish).
const indicatorLineHeight = computed(() => tracksTop.value + (reactiveSongData.measures?.length ?? 0) * rowHeight);
const indicatorLeft = computed(() => sequencerState.indicator.blockId * SEQUENCER_BLOCK_WIDTH);
const indicatorCellTop = computed(() => tracksTop.value + sequencerState.indicator.trackId * rowHeight);
const sequencerMenuBodyRef = ref<HTMLElement | null>(null);
const sequencerMainHeaderRef = ref<HTMLElement | null>(null);
const sequencerMainBodyRef = ref<HTMLElement | null>(null);

// Track names
const instrumentLabelName = computed(() => {
    if (!reactiveSongData.tracks) return [];
    return reactiveSongData.tracks.map((track, index) => {
        const name = track?.name?.trim();
        return name || `Track ${index + 1}`;
    });
});
const activeInstrumentIndex = ref(reactiveSongData.currentTrackId);

const updateTrackNames = () => {
    activeInstrumentIndex.value = reactiveSongData.currentTrackId;
};

// A deep watch on tracks walked every track on each edit; song loads bump songDataVersion.
watch(songDataVersion, updateTrackNames);
watch(() => reactiveSongData.currentTrackId, (newId) => {
    activeInstrumentIndex.value = newId;
});

watch(() => sequencerState.indicator.blockId, scrollToIndicator);

const setFaderRef = (el: any) => {
    if (el) {
        const fader = el as any;
        if (fader.context && fader.id !== undefined) {
            registerMeterCanvas(fader.id, fader.context);
        }
    }
};

const registerFaderContexts = () => {
    const masterFader = masterFaderRef.value as any;
    registerMeterCanvas(0, masterFader?.context ?? null);
};

// The grid's horizontal scrollbar takes height the track column doesn't have; pad the column by it.
// Its vertical scrollbar takes width the bar-number header doesn't have; pad the header by it,
// so both scroll the same distance sideways.
const scrollbarGap = ref(0);
const verticalScrollbarGap = ref(0);
const measureScrollbarGap = () => {
    const body = sequencerMainBodyRef.value;
    if (!body) return;
    scrollbarGap.value = body.offsetHeight - body.clientHeight;
    verticalScrollbarGap.value = body.offsetWidth - body.clientWidth;
};
let bodyResizeObserver: ResizeObserver | null = null;

/** The track column doesn't scroll itself; the wheel over it scrolls the grid, which it follows. */
function forwardMenuWheel(event: WheelEvent) {
    const body = sequencerMainBodyRef.value;
    if (!body || body.scrollHeight <= body.clientHeight) return;
    event.preventDefault();
    body.scrollTop += event.deltaY;
}

/** Moves section labels that would run past the last bar left, so they end at the last bar. */
function fitMarkerLabels() {
    const total = numBlocks.value * SEQUENCER_BLOCK_WIDTH;
    for (const label of Array.from(document.querySelectorAll<HTMLElement>('#masterRowMain .beatText'))) {
        const start = Number(label.dataset.block) * SEQUENCER_BLOCK_WIDTH;
        // offsetWidth is rounded: without the extra pixel a label could stick out by a fraction
        // and make the grid scroll sideways.
        const overflow = Math.min(start, start + label.offsetWidth + 1 - total);
        label.style.left = overflow > 0 ? `${-overflow}px` : '0px';
    }
}

onMounted(() => {
    fitMarkerLabels();
    measureScrollbarGap();
    if (sequencerMainBodyRef.value && typeof ResizeObserver !== 'undefined') {
        bodyResizeObserver = new ResizeObserver(measureScrollbarGap);
        bodyResizeObserver.observe(sequencerMainBodyRef.value);
    }
    registerFaderContexts();
    scrollToIndicator();
    updateTrackNames();
});

onUpdated(() => {
    fitMarkerLabels();
    registerFaderContexts();
    measureScrollbarGap();
});

onBeforeUnmount(() => {
    bodyResizeObserver?.disconnect();
    registerMeterCanvas(0, null);
    for (let i = 1; i <= reactiveSongData.tracks.length; i++) {
        registerMeterCanvas(i, null);
    }
});

const handleTrackLabelClick = (trackId: number) => {
    if (reactiveSongData.currentTrackId !== trackId) {
        const blockId = playback.getCurrentBlock();
        changeTrackWithLoading(trackId, 0, (complete) => {
            nextTick(() => {
                focusEditorPosition({
                    trackId,
                    blockId,
                    voiceId: reactiveSongData.currentVoiceId,
                    beatId: 0,
                    string: 1,
                }, { updatePlaybackPosition: false });
                complete();
            });
        }, {
            onBeforeChange: () => {
                activeInstrumentIndex.value = trackId;
                setIndicator(trackId, blockId);
            },
        });
    }
}

function toggleSequencerWrapperMinimize() {
    sequencerMinimized.value = !sequencerMinimized.value;
}

const numBlocks = computed(() => {
    if (!reactiveSongData.measures || reactiveSongData.measures.length === 0 || !reactiveSongData.measures[0])
        return 0;
    return reactiveSongData.measures[0].length;
});

const hasIntervalSelection = computed(() => blockIntervalStart.value >= 0 && blockIntervalEnd.value >= 0);


/** The colour of a track's row stripe and its filled bars: the palette, or the track's own colour. */
function trackColor(trackId: number): string {
    const color = reactiveSongData.tracks?.[trackId]?.color;
    if (Settings.sequencerTrackColor && color) return `rgb(${color.red}, ${color.green}, ${color.blue})`;
    return colorPalette[trackId % colorPalette.length];
}

const beatStyle = (trackId: number, index: number) => {
    if (!reactiveSongData.measures[trackId] || !reactiveSongData.measures[trackId][index]) {
        return '';
    }
    return editorCore.isBeatEmpty(trackId, index)
        ? ''
        : { background: trackColor(trackId) };
};


/** A click on the row's free space selects the track, like a click on its name. */
function handleRowClick(event: MouseEvent, trackId: number) {
    const target = event.target as HTMLElement | null;
    if (target?.closest('button, input, [role="slider"], .volumeFader')) return;
    handleTrackLabelClick(trackId);
}

// The buttons' lit state is bound to the song data, which syncSongData refreshes.
function toggleTrackFlag(trackId: number, flag: 'mute' | 'solo') {
    if (!reactiveSongData.playBackInstrument?.[trackId]) {
        return;
    }
    editorCore.togglePlayBackInstrumentFlag(trackId, flag);
    syncSongData();
}

function panKnobRotate(scaled: number, trackId: number) {
    if (!reactiveSongData.playBackInstrument || !reactiveSongData.playBackInstrument[trackId]) {
        return;
    }
    editorCore.setPlayBackInstrumentEffect(trackId, 'balance', scaled);
    audioGraph.setEffectGain(trackId, scaled, 'pan');
    syncSongData();
}

function reverbKnobRotate(scaled: number, trackId: number) {
    if (!reactiveSongData.playBackInstrument || !reactiveSongData.playBackInstrument[trackId]) {
        return;
    }
    editorCore.setPlayBackInstrumentEffect(trackId, 'reverb', scaled);
    audioGraph.setEffectGain(trackId, scaled, 'reverb');
    syncSongData();
}

function chorusKnobRotate(scaled: number, trackId: number) {
    if (!reactiveSongData.playBackInstrument || !reactiveSongData.playBackInstrument[trackId]) {
        return;
    }
    editorCore.setPlayBackInstrumentEffect(trackId, 'chorus', scaled);
    audioGraph.setEffectGain(trackId, scaled, 'chorus');
    syncSongData();
}

// Song.tracks and the channels are reactive, so the buttons light up after an import or undo too.
function ampOn(trackId: number): boolean {
    return reactiveSongData.tracks[trackId] != null && trackAmp(trackId).enabled;
}

const ampPanel = ref<{ trackId: number; anchor: DOMRect } | null>(null);

function openAmpPanel(event: MouseEvent, trackId: number) {
    const reopen = ampPanel.value?.trackId !== trackId;
    const anchor = (event.currentTarget as HTMLElement).getBoundingClientRect();
    ampPanel.value = null;
    // the next panel mounts after the old one has recorded its changes
    if (reopen) nextTick(() => { ampPanel.value = { trackId, anchor }; });
}

const trackMenu = ref<{ trackId: number; anchor: HTMLElement } | null>(null);

function toggleTrackMenu(event: MouseEvent, trackId: number) {
    const anchor = event.currentTarget as HTMLElement;
    trackMenu.value = trackMenu.value?.trackId === trackId ? null : { trackId, anchor };
}

function closeAmpPanel() {
    const trackId = ampPanel.value?.trackId;
    ampPanel.value = null;
    // back to the button that opened it, for keyboard users
    if (trackId != null) nextTick(() => document.getElementById(`trackAmp_${trackId}`)?.focus());
}

function formatPan(value: number): string {
    const pan = Math.round(((value - 64) / 63) * 100);
    if (Math.abs(pan) < 2) return 'Center';
    return `${pan < 0 ? 'L' : 'R'} ${Math.abs(pan)}`;
}

function formatAmount(value: number): string {
    return `${Math.round((value / 127) * 100)}%`;
}

const sequencerScrollEvent = (event: Event) => {
    const target = event.target as HTMLElement;
    fastdom.mutate(() => {
        if (sequencerMenuBodyRef.value) {
            sequencerMenuBodyRef.value.scrollTop = target.scrollTop;
        }
        if (sequencerMainHeaderRef.value) {
            sequencerMainHeaderRef.value.scrollLeft = target.scrollLeft;
        }
    });
}

function sequencerClick(e: MouseEvent, trackId: number, voiceId: number) {
    if (sequencerIntervalSet) {
        sequencerIntervalSet = false;
        return;
    }
    fastdom.mutate(() => {
        const target = e.target as HTMLElement | null;
        if (target != null) {
            const { left } = target.getBoundingClientRect();
            const blockId = Math.floor((target.scrollLeft + e.clientX - left) / 30);
            playback.showBar(blockId);
            setIndicator(trackId, blockId);
            if (reactiveSongData.currentTrackId !== trackId) {
                changeTrackWithLoading(trackId, 0, (complete) => {
                    focusEditorPosition({ trackId, blockId, voiceId, beatId: 0, string: 1 });
                    complete();
                }, {
                    onBeforeChange: () => {
                        activeInstrumentIndex.value = trackId;
                    },
                });
            } else {
                focusEditorPosition({ trackId, blockId, voiceId, beatId: 0, string: 1 });
            }
            clearRange();
        }
    });
}

function sequencerMouseMove(e: MouseEvent) {
    const target: HTMLElement | null = e.target as HTMLElement;
    if (target != null
        && sequencerClickDown
        && Math.abs(sequencerMouseDownClientX - e.clientX) > 10) {
        const { left } = target.getBoundingClientRect();
        const startX = Math.min(sequencerMouseDownClientX, e.clientX);
        const endX = Math.max(sequencerMouseDownClientX, e.clientX);
        const lastBlock = numBlocks.value - 1;
        const start = Math.min(lastBlock, Math.max(0, Math.floor((target.scrollLeft + startX - left) / 30)));
        const end = Math.min(lastBlock, Math.max(start, Math.floor((target.scrollLeft + endX - left) / 30)));
        const trackId = reactiveSongData.currentTrackId;
        const voiceId = reactiveSongData.currentVoiceId;
        // initOverlay clears the sequencer range, so the range is set after it.
        startRange(trackId, start, voiceId, 0);
        typedEventBus.emit('navigation.setClickedPos', { trackId, blockId: start, voiceId, beatId: 0, string: 0 });

        const lastBeatId = reactiveSongData.measures[trackId][end][voiceId].length - 1;
        extendRange(trackId, end, voiceId, lastBeatId);
        setSequencerRange(start, end);
        sequencerIntervalSet = true;
    }
}

function sequencerMouseUp() {
    sequencerClickDown = false;
    sequencerMouseDownClientX = 0;
    if (sequencerIntervalSet) {
        applyRangeAsLoop();
    }
}

function sequencerMouseDown(e: MouseEvent) {
    sequencerClickDown = true;
    sequencerMouseDownClientX = e.clientX;
}

function setIndicator(trackId: number, blockId: number) {
    setSequencerIndicator(trackId, blockId);
}

/** Scrolls the bar grid so the indicator's bar is at its left edge. */
function scrollToIndicator() {
    const { blockId } = sequencerState.indicator;
    fastdom.mutate(() => {
        if (sequencerMainBodyRef.value) {
            sequencerMainBodyRef.value.scrollLeft = (blockId * SEQUENCER_BLOCK_WIDTH);
        }
    });
}

</script>