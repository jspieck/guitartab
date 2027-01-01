<template>
  <template v-if="trackId == null">
    <!-- the master has no sends: their column titles sit here, over the knobs -->
    <div class="seqRow__sends seqRow__sendTitles" aria-hidden="true">
      <span class="seqSend">Pan</span><span class="seqSend">Rev</span><span class="seqSend">Cho</span>
    </div>
    <div class="seqRow__inserts">
      <button id="masterEq" type="button" class="seqFx" :class="{ fxActive: eqOn }" :aria-pressed="eqOn"
        aria-label="EQ: master equalizer"
        v-hint="`Master equalizer: shape the tone of the whole song${eqOn ? '' : ' (flat)'}`"
        @click="toggleInsertPanel(DIALOGS.EQUALIZER)">EQ</button>
      <button id="masterComp" type="button" class="seqFx" :class="{ fxActive: compOn }" :aria-pressed="compOn"
        aria-label="Comp: master compressor"
        v-hint="`Master compressor: even out loud and quiet parts${compOn ? '' : ' (bypassed)'}`"
        @click="toggleInsertPanel(DIALOGS.COMPRESSOR)">Comp</button>
    </div>
  </template>
  <template v-else>
    <div class="seqRow__sends">
      <span v-for="send in SENDS" :key="send.key" class="seqSend">
        <RotaryKnob class="seqKnob" :size="20" :show-value="false" :model-value="amount(send)" :min="0" :max="127"
          :bipolar="send.key === 'balance'" :default-value="send.normal" :format="send.format" :aria-label="`${name} ${send.label}`"
          v-hint="`${name} ${send.label}${send.more}: ${send.format(amount(send))} · drag up/down or scroll to change, double-click to reset`"
          @update:model-value="turn(send, $event)" />
      </span>
    </div>
    <div class="seqRow__inserts">
      <button :id="`trackAmp_${trackId}`" type="button" class="seqFx" data-amp-opener :class="{ fxActive: ampOn }" :aria-pressed="ampOn"
        :aria-label="`Amp of ${name}`"
        v-hint="`${name} amp: ${ampOn ? 'on' : 'off'} · click for drive, tone and cabinet`"
        @click="emit('amp', $event)">Amp</button>
      <button :id="`trackEq_${trackId}`" type="button" class="seqFx" :class="{ fxActive: eqOn }" :aria-pressed="eqOn"
        :aria-label="`EQ: equalizer of ${name}`"
        v-hint="`${name} equalizer${eqOn ? '' : ' (flat)'}`"
        @click="toggleInsertPanel(DIALOGS.EQUALIZER)">EQ</button>
      <button :id="`trackComp_${trackId}`" type="button" class="seqFx" :class="{ fxActive: compOn }" :aria-pressed="compOn"
        :aria-label="`Comp: compressor of ${name}`"
        v-hint="`${name} compressor${compOn ? '' : ' (off)'}`"
        @click="toggleInsertPanel(DIALOGS.COMPRESSOR)">Comp</button>
    </div>
  </template>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { vHint } from '../../composables/vHint'
import { useSongData } from '../../composables/useSongData'
import { audioGraph } from '../../services/audio/audioGraph'
import { trackAmp } from '../../services/audio/ampModel'
import { masterCompressor } from '../../services/audio/masterCompressor'
import { masterEqualizer } from '../../services/audio/masterEqualizer'
import { trackCompressorActive, trackEqActive } from '../../services/audio/trackInserts'
import type { PlainModalHandler } from '../../services/dialogs/baseModalHandler'
import { DIALOGS, closeDialog, isDialogOpen, loadDialogHandlers, openDialog, type DialogDefinition } from '../../services/dialogs/dialogs'
import editorCore from '../../services/editor/editorCore'
import RotaryKnob from './RotaryKnob.vue'

/**
 * The sequencer's effect columns of one row, shown with FX on: the sends (pan, reverb, chorus;
 * titled in the master row) and the inserts (lit while the effect changes the sound; a click
 * opens its panel). `trackId` null is the master.
 */
const props = defineProps<{ trackId: number | null; name: string }>()
const emit = defineEmits<{ amp: [event: MouseEvent] }>()

const { reactiveSongData, syncSongData } = useSongData()

const percent = (value: number) => `${Math.round((value / 127) * 100)}%`
function panText(value: number): string {
  const pan = Math.round(((value - 64) / 63) * 100)
  if (Math.abs(pan) < 2) return 'Center'
  return `${pan < 0 ? 'L' : 'R'} ${Math.abs(pan)}`
}

const SENDS = [
  { key: 'balance', gain: 'pan', label: 'pan', more: '', normal: 64, format: panText },
  { key: 'reverb', gain: 'reverb', label: 'reverb', more: ' (room)', normal: 0, format: percent },
  { key: 'chorus', gain: 'chorus', label: 'chorus', more: ' (shimmer)', normal: 0, format: percent },
] as const
type Send = (typeof SENDS)[number]

const channel = computed(() => (props.trackId == null ? undefined : reactiveSongData.playBackInstrument[props.trackId]))
const amount = (send: Send) => channel.value?.[send.key] ?? send.normal

function turn(send: Send, value: number): void {
  if (props.trackId == null || channel.value == null) return
  editorCore.setPlayBackInstrumentEffect(props.trackId, send.key, value)
  audioGraph.setEffectGain(props.trackId, value, send.gain)
  syncSongData()
}

// Song.tracks and the channels are reactive, so these follow undo, imports and the panels.
const has = (trackId: number) => reactiveSongData.tracks[trackId] != null
const ampOn = computed(() => props.trackId != null && has(props.trackId) && trackAmp(props.trackId).enabled)
const eqOn = computed(() =>
  props.trackId == null ? !masterEqualizer.isFlat() : has(props.trackId) && trackEqActive(props.trackId),
)
const compOn = computed(() =>
  props.trackId == null ? !masterCompressor.bypass.value : has(props.trackId) && trackCompressorActive(props.trackId),
)

/** The panels are shared with the mixer's strips: one open on another channel switches instead of closing. */
async function toggleInsertPanel(dialog: DialogDefinition): Promise<void> {
  const { trackId } = props
  const { getDialogHandler } = await loadDialogHandlers()
  const params = getDialogHandler<PlainModalHandler<{ trackId?: number | null }>>(dialog.id).params.value
  if (isDialogOpen(dialog.id) && (params?.trackId ?? null) === trackId) closeDialog(dialog)
  else await openDialog(dialog, { trackId })
}
</script>
