<template>
  <div id="practiceDeck" class="phone-tiles phone-tiles--deck" role="group" aria-label="Practice tools">
    <button v-for="tile in TILES" :id="tile.id" :key="tile.id" type="button" class="phone-tile" :class="{ 'is-on': tile.on?.() }" :aria-pressed="tile.on?.()" @click="tile.run()">
      <AppIcon :name="tile.icon" :size="24" />
      <span>{{ tile.label }}</span>
    </button>
  </div>
</template>

<script setup lang="ts">
import AppIcon from '../AppIcon.vue'
import type { IconName } from '../../assets/icons/icons'
import { DIALOGS, openDialog } from '../../services/dialogs/dialogs'
import { toolbarAction } from '../../services/editor/toolbarActions'
import { openPhoneSheet } from '../../stores/phoneShellState'
import { practiceDockState, setDockInstrument } from '../../stores/practiceDockState'
import { practiceState } from '../../stores/practiceState'

const flip = (key: 'metronome' | 'countIn' | 'bigBeat') => ({
  on: () => practiceState[key],
  run: () => {
    practiceState[key] = !practiceState[key]
  },
})

const TILES: { id: string; label: string; icon: IconName; on?: () => boolean; run: () => void }[] = [
  { id: 'compactMetronome', label: 'Metronome', icon: 'metronome', ...flip('metronome') },
  { id: 'compactCountIn', label: 'Count-in', icon: 'count-in', ...flip('countIn') },
  {
    id: 'compactSpeedTrainer',
    label: 'Speed trainer',
    icon: 'speed-trainer',
    on: () => practiceState.trainer,
    run: () => openPhoneSheet('speed'),
  },
  {
    id: 'compactDockToggle',
    label: 'Fretboard',
    icon: 'fretboard',
    on: () => practiceDockState.instrument !== 'off',
    run: () => setDockInstrument(practiceDockState.instrument === 'off' ? 'guitar' : 'off'),
  },
  { id: 'compactTuner', label: 'Tuner', icon: 'tuner', run: () => toolbarAction('tunerButton').run() },
  { id: 'compactBeatCounter', label: 'Beat counter', icon: 'eye', ...flip('bigBeat') },
  { id: 'compactListen', label: 'Play along', icon: 'record', run: () => void openDialog(DIALOGS.LISTEN) },
  { id: 'compactRecording', label: 'Recording', icon: 'speaker', run: () => void openDialog(DIALOGS.RECORDING) },
]
</script>
