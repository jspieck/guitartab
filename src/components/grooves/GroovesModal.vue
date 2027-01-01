<template>
  <BaseModal :modal-id="DIALOGS.GROOVES.id">
    <template #title>Grooves</template>
    <div class="grooves">
      <div class="grooves__modes" role="tablist" aria-label="Where the grooves come from" @keydown="onTabKey">
        <button v-for="(label, one) in MODES" :id="`groovesTab-${one}`" :key="one" type="button" role="tab"
          aria-controls="groovesBrowse" :aria-selected="mode === one" :tabindex="mode === one ? 0 : -1" @click="mode = one">{{ label }}</button>
      </div>
      <section id="groovesBrowse" class="grooves__browse" role="tabpanel" :aria-labelledby="`groovesTab-${mode}`">
        <div v-if="mode === 'library'" class="grooves__filters">
          <select v-model="filter.genre" aria-label="Genre">
            <option value="">All genres</option>
            <option v-for="genre in GENRES" :key="genre" :value="genre">{{ genre }}</option>
          </select>
          <select v-model="filter.meter" aria-label="Time signature">
            <option value="">Any time</option>
            <option v-for="one in METERS" :key="one" :value="one">{{ one }}</option>
          </select>
          <select v-model="filter.feel" aria-label="Feel">
            <option value="">Any feel</option>
            <option v-for="(label, feel) in FEELS" :key="feel" :value="feel">{{ label }}</option>
          </select>
          <select v-model.number="filter.energy" aria-label="Energy">
            <option :value="0">Any energy</option>
            <option :value="1">Quiet</option>
            <option :value="2">Medium</option>
            <option :value="3">Loud</option>
          </select>
        </div>
        <div v-if="mode === 'riff' && follow" class="modal-field modal-field-compact">
          <label for="groovesFollow">Follow</label>
          <select id="groovesFollow" v-model.number="followed">
            <option v-for="one in followable" :key="one.trackId" :value="one.trackId">{{ one.name }}</option>
          </select>
        </div>
        <GrooveList v-if="offers.length > 0" :model-value="offer?.id ?? ''" class="grooves__list" :class="{ 'grooves__list--short': mode !== 'library' }" :offers="offers" :meter="meter"
          name="groove" label="Grooves" @update:model-value="selectedId = $event" />
        <div v-else-if="mode === 'mine'" class="grooves__empty">
          <p>No grooves of your own yet. Write one in the step grid, then save its bars there.</p>
          <button type="button" class="modal-secondary-button" @click="openDialog(DIALOGS.DRUM_GRID)">Open the step grid</button>
        </div>
        <p v-else-if="mode === 'riff'" class="grooves__empty">No guitar or bass part plays in {{ barsText(range.first, range.last) }}. Choose other bars below.</p>
        <p v-else class="grooves__empty">No groove matches all of this.
          <button type="button" class="modal-secondary-button" @click="clearFilter">Show all</button>
        </p>
        <p class="grooves__hint" aria-live="polite">{{ listLine }}</p>
      </section>

      <section v-if="offer" class="grooves__detail" :aria-label="offer.name">
        <div>
          <h3 class="grooves__name">{{ offer.name }}</h3>
          <p class="grooves__hint">{{ offer.about }}</p>
          <button v-if="mode === 'mine'" id="groovesDelete" type="button" class="modal-secondary-button grooves__delete" @click="removeMine">
            <AppIcon name="trash" /> Delete this groove
          </button>
        </div>

        <ol class="grooves__phrase" aria-label="One phrase">
          <li v-for="(one, i) in phrase" :key="i" class="grooves__phrase-bar"
            :class="{ 'grooves__phrase-bar--playing': playingHere && preview.bar % phrase.length === i }">
            <span class="grooves__phrase-picture"><GrooveBar v-if="one.bar" :bar="one.bar" :meter="one.meter" /></span>
            <span class="grooves__phrase-label">{{ ROLES[one.role] }}</span>
          </li>
        </ol>

        <div class="grooves__listen">
          <button id="groovesListen" type="button" class="modal-secondary-button" :aria-pressed="playingHere && !preview.withSong"
            @click="listen(false)">
            <AppIcon :name="playingHere && !preview.withSong ? 'stop' : 'play'" /> Drums alone
          </button>
          <button id="groovesListenSong" type="button" class="modal-secondary-button" :aria-pressed="playingHere && preview.withSong"
            @click="listen(true)">
            <AppIcon :name="playingHere && preview.withSong ? 'stop' : 'play'" /> With the song
          </button>
          <span v-if="preview.loading" class="grooves__hint" role="status">Loading the drums…</span>
        </div>

        <div class="grooves__options">
          <div class="modal-field modal-field-compact">
            <label for="groovesFills">Fills</label>
            <select id="groovesFills" v-model.number="options.fillEvery">
              <option :value="0">None</option>
              <option :value="4">Every 4 bars</option>
              <option :value="8">Every 8 bars</option>
            </select>
          </div>
          <div class="modal-field modal-field-compact">
            <label for="groovesDensity">How busy</label>
            <select id="groovesDensity" v-model="options.density">
              <option value="sparse">Sparse</option>
              <option value="written">As written</option>
              <option value="busy">Busy</option>
            </select>
          </div>
          <div class="modal-field modal-field-compact">
            <label for="groovesHands">Time on</label>
            <select id="groovesHands" v-model="options.hands">
              <option value="written">As written</option>
              <option value="hat">Hi-hat</option>
              <option value="ride">Ride</option>
              <option value="toms">Toms</option>
            </select>
          </div>
        </div>
        <div class="grooves__checks">
          <span class="modal-checkbox-row"><input id="groovesCrash" v-model="options.crash" type="checkbox" />
            <label for="groovesCrash">Crash at section starts</label></span>
          <span class="modal-checkbox-row"><input id="groovesIntro" v-model="options.intro" type="checkbox" />
            <label for="groovesIntro">Intro bar</label></span>
          <span class="modal-checkbox-row"><input id="groovesEnding" v-model="options.ending" type="checkbox" />
            <label for="groovesEnding">Ending bar</label></span>
        </div>
      </section>

      <div class="grooves__footer">
        <fieldset class="grooves__targets">
          <legend class="grooves__legend">Fill</legend>
          <span v-for="one in targets" :key="one.id" class="modal-checkbox-row">
            <input :id="`groovesTarget-${one.id}`" v-model="target" type="radio" name="groovesTarget" :value="one.id"
              :disabled="one.range == null" />
            <label :for="`groovesTarget-${one.id}`">{{ one.label }}</label>
          </span>
        </fieldset>
        <div class="grooves__submit">
          <p id="groovesStatus" class="grooves__hint" aria-live="polite">{{ statusLine }}</p>
          <button v-if="message" id="groovesUndo" type="button" class="modal-secondary-button" @click="undoFill">Undo</button>
          <button id="groovesFill" type="button" class="modal-primary-button" :disabled="!canFill" @click="fill">Fill the bars</button>
        </div>
      </div>
    </div>
  </BaseModal>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue'
import AppIcon from '../AppIcon.vue'
import BaseModal from '../BaseModal.vue'
import GrooveBar from './GrooveBar.vue'
import GrooveList from './GrooveList.vue'
import { filterGrooves, type GrooveFilter, GROOVES } from '../../data/grooves'
import { GENRES, grooveMeters, type GrooveFeel, type MeterName } from '../../data/grooves/format'
import { type BarRole, DEFAULT_FILL_OPTIONS, type FillOptions, planDrums } from '../../data/grooves/plan'
import { undoHistory } from '../../services/editor/editCommands'
import { DIALOGS, openDialog } from '../../services/dialogs/dialogs'
import {
  type FillTarget,
  fillDrums,
  grooveTrack,
  sectionName,
  songBars,
  targetBars,
} from '../../services/grooves/fillCommands'
import { loadMyGrooves, removeMyGroove } from '../../services/grooves/myGrooves'
import { canPlay, type DrumOffer, grooveOffer, previewBars } from '../../services/grooves/offers'
import { previewAlone, previewWithSong, stopGroovePreview } from '../../services/grooves/preview'
import { riffOf, riffOffers, riffTracks } from '../../services/grooves/riffGrooves'
import { isDialogOpen } from '../../stores/dialogState'
import { groovePreviewState as preview } from '../../stores/groovePreviewState'
import { myGroovesState } from '../../stores/myGroovesState'
import { showNotification } from '../../stores/notificationState'
import { renderVersionState } from '../../stores/renderVersionState'
import Song from '../../stores/song'

const FEELS: Record<GrooveFeel, string> = {
  straight: 'Straight',
  shuffle: 'Shuffle, swing',
  'half-time': 'Half-time',
  'double-time': 'Double-time',
}
const ROLES: Record<BarRole, string> = {
  groove: 'Groove',
  'small fill': 'Short fill',
  'big fill': 'Big fill',
  intro: 'Intro',
  ending: 'Ending',
}
const METERS = [...new Set(GROOVES.flatMap(grooveMeters))]
const LIBRARY = GROOVES.map(grooveOffer)

const MODES = { library: 'Library', riff: 'For this riff', mine: 'My grooves' } as const
type Mode = keyof typeof MODES

const mode = ref<Mode>('library')
const filter = reactive<GrooveFilter>({ genre: '', feel: '', meter: '', energy: 0 })
const options = reactive<FillOptions>({ ...DEFAULT_FILL_OPTIONS })
const selectedId = ref(LIBRARY[0].id)
const target = ref<FillTarget>('selection')
const message = ref('')

const library = computed(() => {
  const ids = new Set(filterGrooves(GROOVES, filter).map((groove) => groove.id))
  return LIBRARY.filter((one) => ids.has(one.id))
})
/** The arrow keys go from tab to tab. */
function onTabKey(event: KeyboardEvent) {
  const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key]
  if (step == null) return
  const all = Object.keys(MODES) as Mode[]
  mode.value = all[(all.indexOf(mode.value) + step + all.length) % all.length]
  document.getElementById(`groovesTab-${mode.value}`)?.focus()
}

// --- Drums for a riff --------------------------------------------------------

const followed = ref(-1)
// (read again after every edit: the song's notes are read past its reactivity)
const followable = computed(() => (renderVersionState.song, mode.value === 'riff' ? riffTracks(range.value) : []))
/** The part the drums follow: the one chosen, else the shown track, else the first. */
const follow = computed(
  () =>
    followable.value.find((one) => one.trackId === followed.value) ??
    followable.value.find((one) => one.trackId === Song.currentTrackId) ??
    followable.value[0] ??
    null,
)
watch(follow, (part) => part && (followed.value = part.trackId))
const riff = computed(() => (renderVersionState.song, follow.value && riffOf(follow.value.trackId, range.value)))

const offers = computed<DrumOffer[]>(() => {
  if (mode.value === 'library') return library.value
  if (mode.value === 'mine') return myGroovesState.grooves.map(grooveOffer)
  return riff.value ? riffOffers(riff.value, bars.value[0].bpm) : []
})
const listLine = computed(() => {
  if (mode.value === 'library') return `${library.value.length} of ${GROOVES.length} grooves`
  if (mode.value === 'mine' || riff.value == null) return ''
  const notes = riff.value.bars.flatMap((bar) => bar.weights.filter((weight) => weight > 0)).length
  const accents = riff.value.accents.flat().filter(Boolean).length
  return `${accents} of the riff's ${notes} ${notes === 1 ? 'note' : 'notes'} stand out. The drums follow them.`
})

function removeMine() {
  const gone = offer.value
  if (gone == null) return
  const restore = removeMyGroove(gone.id)
  showNotification(`“${gone.name}” was deleted.`, 'info', { label: 'Undo', run: restore })
}

const offer = computed(() => offers.value.find((one) => one.id === selectedId.value) ?? offers.value[0] ?? null)

function clearFilter() {
  Object.assign(filter, { genre: '', feel: '', meter: '', energy: 0 })
}

// --- Where it goes ---------------------------------------------------------

const barsText = (first: number, last: number) => (first === last ? `bar ${first + 1}` : `bars ${first + 1}–${last + 1}`)
const targets = computed(() => {
  const selection = targetBars('selection')!
  const section = targetBars('section')
  const song = targetBars('song')!
  return [
    { id: 'selection' as const, range: selection, label: selection.first === selection.last ? `Bar ${selection.first + 1}` : `Selected ${barsText(selection.first, selection.last)}` },
    {
      id: 'section' as const,
      range: section,
      label: section ? `Section “${sectionName()}”, ${barsText(section.first, section.last)}` : 'Section (no markers)',
    },
    { id: 'song' as const, range: song, label: `Whole song, ${song.last + 1} bars` },
  ]
})
const range = computed(() => (targets.value.find((one) => one.id === target.value && one.range) ?? targets.value[0]).range!)
const bars = computed(() => songBars(range.value))
const meter = computed<MeterName>(() => (mode.value === 'library' && filter.meter) || bars.value[0].meter)

/** Bars of the target the groove has nothing for, by time signature. */
const unplayable = computed(() => bars.value.filter((bar) => offer.value != null && !canPlay(offer.value, bar.meter)))
const canFill = computed(() => offer.value != null && unplayable.value.length < bars.value.length)
const statusLine = computed(() => {
  if (message.value) return message.value
  const count = unplayable.value.length
  if (offer.value == null || count === 0) {
    const track = grooveTrack()
    return track < 0 ? 'Adds a drum track.' : `Replaces these bars of ${Song.tracks[track].name}.`
  }
  const meters = [...new Set(unplayable.value.map((bar) => bar.meter))].join(', ')
  if (!canFill.value) return `${offer.value.name} has no bar in ${meters}.`
  return `${count} ${count === 1 ? 'bar' : 'bars'} in ${meters} ${count === 1 ? 'stays' : 'stay'} as written.`
})

function fill() {
  if (offer.value == null) return
  stopGroovePreview()
  const result = fillDrums(offer.value.source, range.value, options, `Groove: ${offer.value.name}`)
  if (result == null) return
  const where = result.addedTrack ? 'a new drum track' : Song.tracks[result.trackId].name
  message.value = `${offer.value.name} is in ${result.filled} ${result.filled === 1 ? 'bar' : 'bars'} of ${where}.`
}

function undoFill() {
  undoHistory.undo()
  message.value = ''
}
// What was done stays said until something else is chosen.
watch([mode, followed, selectedId, target, options, filter], () => (message.value = ''))

// --- Listening -------------------------------------------------------------

const phrase = computed(() => (offer.value ? previewBars(offer.value, bars.value, options) : []))
const songPlan = computed(() => (offer.value ? planDrums(offer.value.source, bars.value, options) : []))
const playingHere = computed(() => preview.playing != null)

function listen(withSong: boolean) {
  const same = playingHere.value && preview.withSong === withSong
  stopGroovePreview()
  if (same || offer.value == null) return
  // Both ask for the bars as they go, so another groove or option is heard at the next hit.
  if (withSong) void previewWithSong('grooves', range.value, (place) => songPlan.value[place] ?? null)
  else void previewAlone('grooves', () => phrase.value)
}
watch(
  () => isDialogOpen(DIALOGS.GROOVES.id),
  (open) => {
    if (open) {
      loadMyGrooves()
      message.value = ''
      // the song's own time signature first, when there are grooves for it
      const own = bars.value[0].meter
      filter.meter = METERS.includes(own) ? own : ''
      const range = targetBars('selection')!
      if (range.first === range.last) target.value = targetBars('section') ? 'section' : 'song'
      else target.value = 'selection'
    } else stopGroovePreview()
  },
  { immediate: true },
)
// The bars a preview with the song loops are fixed when it starts.
watch(target, () => preview.withSong && stopGroovePreview())
onBeforeUnmount(stopGroovePreview)
</script>

<style scoped>
.grooves {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.1fr);
  gap: 14px 20px;
  width: min(720px, calc(100vw - 66px));
}
.grooves__browse,
.grooves__detail {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
}
.grooves__filters {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px;
}
.grooves select {
  width: 100%;
  min-width: 0;
  height: var(--control-height);
  padding-left: var(--control-padding-x);
  border: 1px solid var(--color-border);
  border-radius: 10px;
  background-color: var(--color-field);
  color: inherit;
  font-size: 13px;
}
/* Tabs over the whole width, as in the song sheet. */
.grooves__modes {
  display: flex;
  grid-column: 1 / -1;
  gap: 4px;
  border-bottom: 1px solid var(--color-divider);
}
.grooves__modes button {
  margin-bottom: -1px;
  padding: 6px 12px;
  border: 0;
  border-bottom: 2px solid transparent;
  background: none;
  color: var(--color-text-muted);
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}
.grooves__modes button:hover {
  color: var(--color-text);
}
.grooves__modes button[aria-selected='true'] {
  border-bottom-color: var(--color-accent);
  color: var(--color-text);
}
.grooves__modes button:focus-visible {
  outline: 2px solid var(--color-focus);
  outline-offset: -2px;
}
.grooves__list {
  height: 320px;
}
.grooves__list--short {
  height: auto;
  max-height: 320px;
}
.grooves__empty,
.grooves__hint {
  margin: 0;
  color: var(--color-text-muted);
  font-size: 12px;
  line-height: 1.4;
}
.grooves__empty p {
  margin: 0 0 8px;
}
.grooves__delete {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-top: 8px;
}
.grooves__name {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
}
.grooves__phrase {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.grooves__phrase-bar {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-height: 0;
  padding: 5px;
  line-height: 1.3;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-surface-sunken);
}
.grooves__phrase-bar--playing {
  border-color: var(--color-accent);
  box-shadow: 0 0 0 1px var(--color-accent);
}
.grooves__phrase-picture {
  height: 34px;
}
.grooves__phrase-label {
  color: var(--color-text-muted);
  font-size: 11px;
}
.grooves__listen {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.grooves__listen .modal-secondary-button {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.grooves__options {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}
.grooves__checks,
.grooves__targets {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 16px;
}
.grooves__targets {
  margin: 0;
  padding: 0;
  border: 0;
}
.grooves__legend {
  float: left;
  margin-right: 12px;
  padding: 0;
  color: var(--color-text-muted);
  font-size: 12px;
  font-weight: 600;
  line-height: 20px;
}
/* The buttons stay in view while the body scrolls. */
.grooves__footer {
  position: sticky;
  bottom: -16px;
  display: flex;
  flex-direction: column;
  grid-column: 1 / -1;
  gap: 8px;
  margin-bottom: -16px;
  padding: 10px 0 16px;
  border-top: 1px solid var(--color-divider);
  background: var(--color-surface);
}
.grooves__submit {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.grooves__submit #groovesStatus {
  flex: 1;
}
.grooves__submit button {
  flex: none;
}
@media (max-width: 899px) {
  .grooves {
    grid-template-columns: minmax(0, 1fr);
    width: auto;
  }
  .grooves__list {
    height: 190px;
  }
  .grooves__list--short {
    height: auto;
    max-height: 190px;
  }
}
</style>

<style>
/* Wider than the shared dialog maximum (420 px): the list on the left, the groove on the right. */
@media (min-width: 900px) {
  #groovesModal.modal {
    max-width: min(760px, calc(100vw - 32px));
  }
}
</style>
