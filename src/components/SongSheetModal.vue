<template>
  <BaseModal :modal-id="DIALOGS.SONG_SHEET.id" resize="x">
    <template #title>Song sheet</template>
    <div class="song-sheet" :style="{ '--sheet-size': `${fontSize}px` }">
      <div class="song-sheet__modes" role="tablist" aria-label="Song sheet">
        <button
          id="songSheetTabView"
          type="button"
          role="tab"
          :aria-selected="mode === 'sheet'"
          :class="{ 'is-selected': mode === 'sheet' }"
          @click="mode = 'sheet'"
        >
          Chords and lyrics
        </button>
        <button
          id="songSheetTabPaste"
          type="button"
          role="tab"
          :aria-selected="mode === 'paste'"
          :class="{ 'is-selected': mode === 'paste' }"
          @click="mode = 'paste'"
        >
          Paste a chord sheet
        </button>
      </div>

      <template v-if="mode === 'sheet'">
        <div class="song-sheet__controls" role="group" aria-label="Sheet options">
          <div class="song-sheet__control" role="group" aria-label="Transpose">
            <span class="song-sheet__label" aria-hidden="true">Transpose</span>
            <button id="songSheetDown" type="button" class="song-sheet__step" aria-label="Transpose down a semitone" @click="transpose -= 1">−</button>
            <output id="songSheetTranspose" class="song-sheet__value" aria-live="polite">{{ transposeLabel }}</output>
            <button id="songSheetUp" type="button" class="song-sheet__step" aria-label="Transpose up a semitone" @click="transpose += 1">+</button>
          </div>
          <div class="song-sheet__control">
            <label for="songSheetCapo" class="song-sheet__label">Capo</label>
            <select id="songSheetCapo" v-model.number="capo">
              <option v-for="fret in CAPOS" :key="fret" :value="fret">{{ fret === 0 ? 'none' : fret }}</option>
            </select>
            <button id="songSheetSuggestCapo" type="button" class="song-sheet__link" :disabled="chords.length === 0"
              :title="capoHint" @click="applySuggestedCapo">Easiest</button>
          </div>
          <div class="song-sheet__control" role="group" aria-label="Text size">
            <button id="songSheetSmaller" type="button" class="song-sheet__step song-sheet__scroll" aria-label="Smaller text"
              @click="fontSize = Math.max(12, fontSize - 2)"><AppIcon name="zoom-out" :size="14" /></button>
            <button id="songSheetLarger" type="button" class="song-sheet__step song-sheet__scroll" aria-label="Larger text"
              @click="fontSize = Math.min(32, fontSize + 2)"><AppIcon name="zoom-in" :size="14" /></button>
          </div>
          <label class="song-sheet__control song-sheet__check">
            <input id="songSheetDiagrams" v-model="showDiagrams" type="checkbox" /> Diagrams
          </label>
          <div class="song-sheet__control" role="group" aria-label="Auto-scroll">
            <button id="songSheetScroll" type="button" class="song-sheet__step song-sheet__scroll" :aria-pressed="scrolling"
              :aria-label="scrolling ? 'Stop scrolling' : 'Scroll by itself'" @click="toggleScroll">
              <AppIcon :name="scrolling ? 'pause' : 'play'" :size="14" />
            </button>
            <label for="songSheetSpeed" class="visually-hidden">Scroll speed</label>
            <input id="songSheetSpeed" v-model.number="speed" type="range" min="5" max="80" step="5" class="song-sheet__speed" />
          </div>
        </div>

        <div ref="pageRef" class="song-sheet__page" tabindex="0" aria-label="Song sheet" @wheel.passive="onUserScroll"
          @touchstart.passive="onUserScroll">
          <template v-if="hasContent">
            <h2 class="song-sheet__title">{{ shown.title || 'Untitled' }}</h2>
            <p v-if="byline" class="song-sheet__byline">{{ byline }}</p>
            <p v-if="info" class="song-sheet__info">{{ info }}</p>
            <div v-if="showDiagrams && diagrams.length > 0" ref="diagramsRef" class="song-sheet__diagrams">
              <svg v-for="diagram in diagrams" :key="diagram.name" class="song-sheet__diagram" viewBox="-18 -36 82 102"
                width="82" height="102" role="img" :aria-label="diagramLabel(diagram)">
                <ChordDiagram :chord-data="{ name: diagram.name, frets: [...diagram.frets].reverse() }" :x-offset="0" :y-offset="0" />
              </svg>
            </div>
            <section v-for="(section, s) in shown.sections" :key="s" class="song-sheet__section" :class="`is-${section.kind}`">
              <h3 v-if="section.label" class="song-sheet__label-heading">{{ section.label }}</h3>
              <template v-for="(line, l) in section.lines" :key="l">
                <p v-if="line.kind === 'comment'" class="song-sheet__comment">{{ line.text }}</p>
                <p v-else class="song-sheet__line">
                  <span v-for="(segment, g) in line.segments" :key="g" class="song-sheet__segment"
                    :class="{ 'has-chord': segment.chord != null }"><b v-if="segment.chord != null"
                      class="song-sheet__chord">{{ segment.chord }}</b><span class="song-sheet__words">{{ segment.text || '\u00a0' }}</span></span>
                </p>
              </template>
            </section>
          </template>
          <p v-else class="song-sheet__empty">
            This song has no chord names or lyrics yet. Add chords with the chord tool and lyrics with Shift+L, or
            <button type="button" class="song-sheet__link" @click="mode = 'paste'">paste a chord sheet</button>.
          </p>
        </div>

        <div class="modal-footer-buttons song-sheet__footer">
          <button id="songSheetPrint" type="button" class="modal-secondary-button" :disabled="!hasContent" @click="print">Print…</button>
          <button id="songSheetPdf" type="button" class="modal-secondary-button" :disabled="!hasContent" @click="pdf">PDF</button>
          <button id="songSheetChordPro" type="button" class="modal-secondary-button" :disabled="!hasContent" @click="chordPro">ChordPro</button>
          <button id="songSheetCopy" type="button" class="modal-secondary-button" :disabled="!hasContent" @click="copyText">Copy as text</button>
        </div>
      </template>

      <template v-else>
        <p class="modal-body-text song-sheet__intro">
          Paste chords over lyrics (a chord line above each lyric line) or ChordPro (<code>[Am]words</code>,
          <code>{title: …}</code>). It opens as a new song: a strummed guitar with the chords and lyrics, ready to play,
          transpose and print. Files: Open file takes .cho and .txt too.
        </p>
        <label for="songSheetText" class="visually-hidden">Chord sheet text</label>
        <textarea id="songSheetText" v-model="pasteState.text" class="song-sheet__text" spellcheck="false"
          :placeholder="PLACEHOLDER" aria-describedby="songSheetStatus" />
        <p id="songSheetStatus" class="song-sheet__status" :class="{ 'is-error': pasteError }" role="status">
          {{ pasteError || pasteSummary }}
        </p>
        <div class="modal-footer-buttons song-sheet__footer">
          <button id="songSheetExample" type="button" class="modal-secondary-button" @click="pasteState.text = PLACEHOLDER">Example</button>
          <button id="songSheetOpen" type="button" class="modal-primary-button" :disabled="!pasteParsed.ok"
            @click="openPasted">Open as new song</button>
        </div>
      </template>
    </div>
  </BaseModal>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, reactive, ref, shallowRef, watch } from 'vue'
import BaseModal from './BaseModal.vue'
import AppIcon from './AppIcon.vue'
import ChordDiagram from './tab/ChordDiagram.vue'
import { DIALOGS, openDialog } from '../services/dialogs/dialogs'
import { getDialogHandler } from '../services/dialogs/dialogHandlers'
import type { PlainModalHandler } from '../services/dialogs/baseModalHandler'
import { isDialogOpen } from '../stores/dialogState'
import { typedEventBus } from '../utils/typedEventBus'
import { confirmReplaceUnsavedSong } from '../services/songAutosave'
import { showUserMessage } from '../services/userNotifications'
import { suggestCapo, transposeChordName } from '../utils/songTranspose'
import {
  currentSongSheet,
  diagramFor,
  downloadChordPro,
  downloadSheetPdf,
  openSheetText,
  printSheet,
  type SongSheet,
} from '../services/chordSheet/chordSheetCommands'
import {
  emptySheet,
  looksLikeChordPro,
  parseChordSheet,
  sheetChords,
  sheetSummary,
  transposeSheet,
  writeChordsOverLyrics,
  type ChordSheet,
} from '../services/chordSheet/sheetModel'
import type { SheetDiagram } from '../services/chordSheet/sheetPdf'

type Mode = 'sheet' | 'paste'

const handler = getDialogHandler<PlainModalHandler<{ mode?: Mode }>>(DIALOGS.SONG_SHEET.id)

const CAPOS = Array.from({ length: 10 }, (_, fret) => fret)
const FLAT_KEYS = new Set(['F', 'Bb', 'Eb', 'Ab', 'Db', 'Gb', 'Dm', 'Gm', 'Cm', 'Fm', 'Bbm', 'Ebm'])
const PLACEHOLDER = `Morning Road - The Testers

[Verse]
G                C
Walking down the morning road
    D            Em
The sun is on my shoulder

[Chorus]
C       G         D
Sing it out, sing it loud`

const mode = ref<Mode>('sheet')
const source = shallowRef<SongSheet>({ sheet: emptySheet(), diagrams: new Map() })
const transpose = ref(0)
const capo = ref(0)
const fontSize = ref(17)
const showDiagrams = ref(true)
const speed = ref(20)
const scrolling = ref(false)
const pageRef = ref<HTMLElement | null>(null)
const diagramsRef = ref<HTMLElement | null>(null)

// Auto-scroll state (declared before the open watcher below runs `stopScroll`).
let frame = 0
let last = 0
let carry = 0

// What was pasted stays between openings.
const pasteState = reactive({ text: '', error: '' })

function refresh(): void {
  source.value = currentSongSheet()
}

function reset(): void {
  stopScroll()
  mode.value = handler.params.value?.mode ?? 'sheet'
  refresh()
  transpose.value = 0
  capo.value = source.value.sheet.capo
  pasteState.error = ''
  pageRef.value?.scrollTo({ top: 0 })
}

watch(() => isDialogOpen(DIALOGS.SONG_SHEET.id), (open) => (open ? reset() : stopScroll()), { immediate: true })
// The sheet follows edits while it is open (it is cheap to rebuild).
const onSongChanged = () => {
  if (isDialogOpen(DIALOGS.SONG_SHEET.id)) refresh()
}
typedEventBus.on('song-data-changed', onSongChanged)
typedEventBus.on('song-loaded', onSongChanged)
onBeforeUnmount(() => {
  typedEventBus.off('song-data-changed', onSongChanged)
  typedEventBus.off('song-loaded', onSongChanged)
  stopScroll()
})

const base = computed(() => source.value.sheet)
/** Semitones the shown shapes move: the transposition, and back down by a higher capo. */
const shapeShift = computed(() => transpose.value + base.value.capo - capo.value)
/** Whether a key, moved by `semitones`, is written with flats. */
function flatKey(key: string, semitones: number): boolean {
  const reference = /^([A-G][#b]?)(m(?!aj))?/.exec(key)
  if (reference == null) return false
  return FLAT_KEYS.has(transposeChordName(reference[1], semitones, true) + (reference[2] ?? ''))
}
/** The shapes are spelled for their own key: the sheet's key, or else its first chord. */
const flats = computed(() => flatKey(base.value.key || sheetChords(base.value)[0] || '', shapeShift.value))
const soundingKey = computed(() =>
  base.value.key ? transposeChordName(base.value.key, transpose.value, flatKey(base.value.key, transpose.value)) : '',
)

const shown = computed<ChordSheet>(() => {
  const moved = transposeSheet(base.value, shapeShift.value, flats.value)
  return { ...moved, key: soundingKey.value, capo: capo.value }
})
const chords = computed(() => sheetChords(shown.value))
const hasContent = computed(() => shown.value.sections.length > 0)

const diagrams = computed<SheetDiagram[]>(() =>
  // The song's own diagrams fit the names as written; moved names get the built-in shapes.
  chords.value.map((name) => diagramFor(name, shapeShift.value === 0 ? source.value.diagrams : new Map())),
)

const transposeLabel = computed(() => (transpose.value === 0 ? '0' : transpose.value > 0 ? `+${transpose.value}` : `−${-transpose.value}`))
const byline = computed(() => [shown.value.subtitle, shown.value.artist].filter(Boolean).join(' · '))
const info = computed(() =>
  [
    capo.value > 0 ? `Capo ${capo.value}` : '',
    soundingKey.value ? `Key of ${soundingKey.value}` : '',
    shown.value.tempo ? `${shown.value.tempo} bpm` : '',
    shown.value.time && shown.value.time !== '4/4' ? shown.value.time : '',
  ]
    .filter(Boolean)
    .join(' · '),
)

/** Sounding chord names (shape + capo), for the capo with the most open shapes. */
const capoSuggestion = computed(() => {
  const sounding = chords.value.map((name) => transposeChordName(name, capo.value, false))
  return suggestCapo(sounding)
})
const capoHint = computed(() => {
  const { capo: fret, openChords, total } = capoSuggestion.value
  return `Capo ${fret}: ${openChords} of ${total} chords are open shapes`
})
function applySuggestedCapo(): void {
  capo.value = capoSuggestion.value.capo
}

function diagramLabel(diagram: SheetDiagram): string {
  if (!diagram.frets.some((fret) => fret >= 0)) return diagram.name
  const frets = diagram.frets.map((fret) => (fret < 0 ? 'x' : String(fret))).join(' ')
  return `${diagram.name}: ${frets}`
}

// --- Auto-scroll ---------------------------------------------------------------------------

function step(now: number): void {
  const page = pageRef.value
  if (page == null || !scrolling.value) return
  const seconds = last === 0 ? 0 : Math.min(0.1, (now - last) / 1000)
  last = now
  carry += speed.value * seconds
  const whole = Math.floor(carry)
  if (whole > 0) {
    carry -= whole
    page.scrollTop += whole
  }
  if (page.scrollTop + page.clientHeight >= page.scrollHeight - 1) {
    stopScroll()
    return
  }
  frame = requestAnimationFrame(step)
}

function toggleScroll(): void {
  if (scrolling.value) {
    stopScroll()
    return
  }
  scrolling.value = true
  last = 0
  carry = 0
  frame = requestAnimationFrame(step)
}

function stopScroll(): void {
  scrolling.value = false
  cancelAnimationFrame(frame)
}

/** Scrolling by hand while it scrolls itself: it goes on from where the reader put it. */
function onUserScroll(): void {
  last = 0
}

// --- Output ------------------------------------------------------------------------------

function print(): void {
  void printSheet(shown.value, info.value, showDiagrams.value ? (diagramsRef.value?.innerHTML ?? '') : '')
}

function pdf(): void {
  downloadSheetPdf(shown.value, showDiagrams.value ? diagrams.value : [], info.value)
}

function chordPro(): void {
  void downloadChordPro(shown.value)
}

async function copyText(): Promise<void> {
  try {
    await navigator.clipboard.writeText(writeChordsOverLyrics(shown.value))
    showUserMessage('Copied the song sheet as text.', 'info')
  } catch {
    showUserMessage('The browser did not allow copying.', 'error')
  }
}

// --- Pasting -----------------------------------------------------------------------------

const pasteParsed = computed(() => {
  const text = pasteState.text
  if (text.trim() === '') return { ok: false, summary: 'Paste or type a chord sheet.' }
  const sheet = parseChordSheet(text)
  const { sections, lines, chords: chordCount } = sheetSummary(sheet)
  if (lines === 0) return { ok: false, summary: 'No lyric or chord lines found yet.' }
  const kind = looksLikeChordPro(text) ? 'ChordPro' : 'Chords over lyrics'
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`
  const title = sheet.title ? `“${sheet.title}”: ` : ''
  return {
    ok: true,
    summary: `${kind}. ${title}${plural(sections, 'section')}, ${plural(lines, 'line')}, ${plural(chordCount, 'chord')}.`,
  }
})
const pasteSummary = computed(() => pasteParsed.value.summary)
const pasteError = computed(() => pasteState.error)
watch(() => pasteState.text, () => (pasteState.error = ''))

function openPasted(): void {
  if (!confirmReplaceUnsavedSong('the chord sheet')) return
  try {
    openSheetText(pasteState.text)
    // Loading a song closes the dialogs: open the new song's sheet again.
    void openDialog(DIALOGS.SONG_SHEET, { mode: 'sheet' })
  } catch (error) {
    pasteState.error = error instanceof Error ? error.message : 'Could not read the chord sheet.'
  }
}
</script>

<style scoped>
.song-sheet {
  display: flex;
  flex-direction: column;
  gap: 10px;
  width: min(760px, calc(100vw - 66px));
  min-height: 0;
}

.song-sheet__modes {
  display: flex;
  gap: 4px;
  border-bottom: 1px solid var(--color-divider);
}

.song-sheet__modes button {
  padding: 6px 10px;
  border: none;
  border-bottom: 2px solid transparent;
  background: none;
  color: var(--color-text-muted);
  font-size: 13px;
  cursor: pointer;
}

.song-sheet__modes button.is-selected {
  border-bottom-color: var(--color-accent);
  color: var(--color-text);
  font-weight: 600;
}

.song-sheet__controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 16px;
  font-size: 13px;
}

.song-sheet__control {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin: 0;
}

.song-sheet__label {
  margin: 0 4px 0 0;
  color: var(--color-text-muted);
}

.song-sheet__step {
  min-width: 28px;
  height: 28px;
  padding: 0 6px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-surface-raised);
  color: var(--color-text);
  cursor: pointer;
}

.song-sheet__step:hover {
  border-color: var(--color-accent);
}

.song-sheet__scroll {
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.song-sheet__scroll[aria-pressed='true'] {
  background: var(--color-accent-soft);
  color: var(--color-on-accent-soft);
}

.song-sheet__value {
  min-width: 28px;
  text-align: center;
  font-variant-numeric: tabular-nums;
}

.song-sheet__control select {
  height: 28px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-field);
  color: inherit;
}

.song-sheet__speed {
  width: 90px;
}

.song-sheet__check {
  gap: 6px;
}

.song-sheet__link {
  padding: 0 4px;
  border: none;
  background: none;
  color: var(--color-accent);
  font: inherit;
  text-decoration: underline;
  cursor: pointer;
}

.song-sheet__link:disabled {
  color: var(--color-text-faint);
  cursor: default;
}

.song-sheet__page {
  /* the dialog is at most 78vh; its title, the tabs, options and buttons take about 230px */
  box-sizing: border-box;
  height: clamp(200px, calc(78vh - 230px), 680px);
  overflow: auto;
  padding: 16px 20px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-surface-sunken);
  color: var(--color-text);
  font-size: var(--sheet-size);
  line-height: 1.25;
}

.song-sheet__page:focus-visible {
  outline: 2px solid var(--color-focus);
}

.song-sheet__title {
  margin: 0;
  font-size: 1.5em;
}

.song-sheet__byline,
.song-sheet__info {
  margin: 2px 0 0;
  color: var(--color-text-muted);
  font-size: 0.85em;
}

.song-sheet__diagrams {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 6px;
  margin: 12px 0 4px;
}

.song-sheet__diagram {
  flex: none;
}

.song-sheet__section {
  margin-top: 1em;
}

.song-sheet__section.is-chorus {
  padding-left: 0.8em;
  border-left: 3px solid var(--color-accent-soft);
}

.song-sheet__label-heading {
  margin: 0 0 0.2em;
  color: var(--color-text-muted);
  font-size: 0.8em;
  font-weight: 600;
  text-transform: none;
}

.song-sheet__line {
  margin: 0 0 0.35em;
}

.song-sheet__segment {
  display: inline-flex;
  flex-direction: column;
  vertical-align: bottom;
}

.song-sheet__segment.has-chord {
  /* room for the chord name even when its words are shorter */
  min-width: fit-content;
}

.song-sheet__chord {
  padding-right: 0.4em;
  /* 6:1 on the sheet in both themes (accent-strong is 3:1 in dark mode) */
  color: var(--color-accent);
  font-weight: 700;
  white-space: nowrap;
}

.song-sheet__line:not(:has(.has-chord)) .song-sheet__chord {
  display: none;
}

.song-sheet__words {
  white-space: pre;
}

.song-sheet__comment {
  margin: 0.2em 0 0.4em;
  color: var(--color-text-muted);
  font-style: italic;
}

.song-sheet__empty {
  color: var(--color-text-muted);
  font-size: 14px;
}

.song-sheet__footer {
  justify-content: flex-end;
}

.song-sheet__intro {
  margin: 0;
}

.song-sheet__text {
  width: 100%;
  height: min(46vh, 460px);
  padding: 8px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-field);
  color: var(--color-text);
  font-family: ui-monospace, Consolas, 'Courier New', monospace;
  font-size: 13px;
  line-height: 1.35;
  resize: vertical;
}

.song-sheet__status {
  margin: 0;
  color: var(--color-text-muted);
  font-size: 13px;
}

.song-sheet__status.is-error {
  color: var(--color-danger);
}

@media (max-width: 899px) {
  .song-sheet {
    width: auto;
  }
  .song-sheet__page {
    height: 52vh;
    padding: 10px 12px;
  }
}
</style>

<style>
/* Wider than the shared dialog maximum (420 px): room for a lyric line. */
@media (min-width: 900px) {
  #songSheetModal.modal {
    max-width: min(800px, calc(100vw - 32px));
  }
}

/* The print view is outside the dialog (body > #printView), so these are global. */
.song-sheet-print {
  display: none;
}

@media print {
  body.printing .song-sheet-print {
    display: block;
    color: var(--color-text);
    font: 11pt 'Source Sans Pro', sans-serif;
  }
  .song-sheet-print__title {
    margin: 0;
    font-size: 20pt;
  }
  .song-sheet-print__byline,
  .song-sheet-print__info {
    margin: 2pt 0 0;
    color: var(--color-text-muted);
  }
  .song-sheet-print__diagrams {
    display: flex;
    flex-wrap: wrap;
    gap: 4pt;
    margin: 8pt 0;
    break-inside: avoid;
  }
  .song-sheet-print__section {
    margin-top: 10pt;
  }
  .song-sheet-print__section.is-chorus {
    padding-left: 8pt;
    border-left: 2pt solid var(--color-border-strong);
  }
  .song-sheet-print__label {
    margin: 0 0 2pt;
    font-size: 10pt;
    color: var(--color-text-muted);
  }
  .song-sheet-print__line {
    margin: 0 0 4pt;
    font: 10.5pt 'Courier New', monospace;
    white-space: pre-wrap;
    break-inside: avoid;
  }
  .song-sheet-print__chords {
    font-weight: 700;
  }
  .song-sheet-print__comment {
    margin: 2pt 0;
    font-style: italic;
    color: var(--color-text-muted);
  }
}
</style>
