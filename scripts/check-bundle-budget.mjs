#!/usr/bin/env node
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

const DIST_ASSETS = join(process.cwd(), 'dist', 'assets')

const BUDGETS_KB = {
  'index-': 16,
  'framework-': 12,
  'vendor-': 90,
  'tab-renderer-': 60,
  'studio-ui-': 45,
  'studio-panels-': 40,
  // editor, playback and audio, dialog handlers, importers (vite.config.ts EDITOR_CORE_PATHS);
  // 284 KB with the play order, navigation signs and SoundFont loading state of audit Big win 5;
  // 294 KB with the SoundFont engine (envelopes, filters, LFOs, stereo voices, sends, SF3);
  // 302.5 KB with the amp settings, bus routing and GP tone hints of Big win 21 (the DSP is lazy);
  // 307 KB with clef changes, slash beats, rhythm on stems and multi-bar rests of Big win 24
  // (their file-format parts live in the lazy format chunks); 228 KB after Big win 30 moved
  // the dialog handlers, the Guitar Pro readers and fflate into lazy chunks; 243 KB with
  // Big win 29 (dead-note click, re-scheduling on speed changes, tie chains, the graph copy
  // for audio renders: 4.3 KB; the render itself is the lazy audio-export chunk); 236 KB after
  // Big win 32 moved the SoundFont reader into the lazy soundfont chunk; 250 KB with the chord
  // sheet entry points of Big win 41 (open .cho/.txt, Save as ChordPro, the Song sheet action:
  // 1.5 KB; 248 had 15 bytes left); 254 KB with the playing techniques and the human feel of
  // HANDOVER 3.73 (articulation.ts, humanFeel.ts: 5 KB; every note played needs them).
  'editor-core-': 259,
  'notation-': 1100,
  // The shortcut table; the key handler matches every key against it, so it can't be lazy
  // (6.9 KB with the selection, rhythm, voice and transpose keys of audit Big win 8;
  // 8.5 KB with the drum editor's keys)
  'shortcuts-': 10,
  // AppIcon + the generated icon map (scripts/build-icons.mjs)
  'icons-': 40,
  'toolbar-': 32,
  // Rhythm keys, keyboard selection, transpose (vite.config.ts MODULE_CHUNKS)
  'editing-tools-': 8,
  'drum-grid-': 6,
  'demoArrangement-': 10,
  // Amp and cabinet simulation (audit Big win 21), loaded when a track's amp is on
  'amp-sim-': 4,
  // The MIDI file reader and the example song list (audit Big win 23), both loaded on use
  'midi-import-': 12,
  'example-songs-': 20, // 35 songs with their credits: 18 KB
  // Backing tracks from a chord progression (audit Big win 39): parser, styles, generator and
  // commands, loaded by the Jam dialog (23 KB); the song builder it shares with the demo (2 KB)
  'jam-': 28,
  // The groove library (Big win 52): 50 drum grooves and the functions that lay them over bars,
  // shared by the jam; filling the song and the preview, loaded by the Grooves dialog
  'groove-library-': 38,
  'grooves-': 16,
  'GroovesModal-': 16,
  'song-builder-': 4,
  // The text notation the longer example songs are written in; each song is its own chunk
  'song-notation-': 11, // the text notation and the forms songs share: 9 KB
  // Chord sheets and ChordPro (audit Big win 41): parser, writer, song <-> sheet, the vector PDF
  // (25 KB); the Song sheet dialog is its own chunk
  'chord-sheet-': 28,
  'SongSheetModal-': 12,
  // Arranging for the player's hands (audit Big win 40): fingering planner, easy version,
  // transposing; loaded by the Arrange and track settings dialogs. The add-tracks command it
  // shares with the jam is its own small chunk.
  'chord-line-': 28,
  'track-effects-': 10,
  'track-bars-': 2,
  'ChordLineModal-': 8,
  'arranger-view-': 16,
  'arranger-': 32,
  'arrange-': 18,
  'track-insertion-': 3,
  // Writing helpers (audit Big win 44): music theory (chord names, keys, scales, harmony, next
  // chords; 7 KB, shared with the jam, the fretboard overlay and the chord dialog) and the
  // harmonize and bass line commands (8 KB), loaded by the Write a part dialog
  'music-theory-': 18,
  'writing-': 10,
  // Dialog handlers, the Guitar Pro readers and fflate (audit Big win 30), all loaded on use;
  // the handlers 25 KB with the track settings' "keep the sound" of Big win 40
  'dialog-handlers-': 25,
  'gp-import-': 34,
  'zip-': 8,
  // Audio export: render plan, offline render, WAV and Ogg Opus writers (audit Big win 29)
  'audio-export-': 14,
  // Lesson videos: timeline, frame drawing, encoders, MP4 and WebM writers (audit Big win 45)
  // (33 KB: frame drawing, sheet rasterizing, encoders, the MP4 and WebM writers)
  'video-export-': 36,
  'VideoExportModal-': 11,
  // The white-paper tab export (SVG, PDF): PDF export, share preview, lesson video
  'tab-export-': 14,
  // Offline and keeping the drafts (Big win 22): service worker client, song links, two tabs (10 KB)
  'offline-': 12,
  // Reading and streaming the SoundFont (parser, SF3, bank building, loader; Big win 32): 19 KB,
  // loaded right after startup; it took 11 KB out of editor-core
  'soundfont-': 22,
  // Listening (Big win 37): input, note detection, scoring (22 KB); loaded by the Play along dialog
  'listening-': 26,
  // Playing along with a recording (Big win 27): time map, player, storage, tapping (12 KB); the
  // dialog with its waveform (14 KB). The player worklet with the stretcher is a file of its own.
  'recording-': 14,
  'RecordingModal-': 16,
  // The dialog shell; each dialog is its own chunk now (each costs ~0.4 KB of preload list here;
  // 21 KB with the share dialogs of Big win 49; 22.6 KB with the Song sheet of Big win 41;
  // 23.3 KB with the phone's sheet view of Big win 51; grooves, chord line and arranger of 52 + 53
  'ModalsContainer-': 28,
  // The phone app (Big win 51): its shell (15 KB), the note pad, selecting and practice tools (20 KB), what
  // its sheets show (15 KB), and the neck it shares with the guitar dialog and the practice dock
  'phone-shell-': 18,
  'phone-tools-': 21,
  'phone-playing-': 5,
  'phone-home-': 12,
  'phone-sheet-': 5,
  'PhoneSheets-': 17,
  'fretboard-': 6,
  // Share links (Big win 49): the viewer of /s/<id>, its banner, the preview drawing
  'sharedSongView-': 4,
  'SharedSongBanner-': 3,
  'sharePreview-': 2,
  'ShareModal-': 9,
  'ReportShareModal-': 4,
}

function listJsAssets(dir) {
  return readdirSync(dir)
    .filter((name) => name.endsWith('.js'))
    .map((name) => ({
      name,
      bytes: statSync(join(dir, name)).size,
    }))
}

function findBudgetPrefix(fileName) {
  return Object.keys(BUDGETS_KB).find((prefix) => fileName.startsWith(prefix))
}

const assets = listJsAssets(DIST_ASSETS)
const violations = []

for (const asset of assets) {
  const prefix = findBudgetPrefix(asset.name)
  if (!prefix) {
    continue
  }

  const limitBytes = BUDGETS_KB[prefix] * 1024
  if (asset.bytes > limitBytes) {
    violations.push({
      file: asset.name,
      sizeKb: Math.round(asset.bytes / 1024),
      limitKb: BUDGETS_KB[prefix],
    })
  }
}

if (violations.length > 0) {
  console.error('Bundle budget violations:')
  for (const violation of violations) {
    console.error(`- ${violation.file}: ${violation.sizeKb} KB (limit ${violation.limitKb} KB)`)
  }
  // Keep going: a chunk cycle (below) crashes the app and must not hide behind a size overrun.
  process.exitCode = 1
}

// Two chunks that import each other statically run in an order where one reads the other's
// bindings before they exist ("Cannot access 'x' before initialization" at startup).
function findChunkCycles(fileNames) {
  const imports = new Map(
    fileNames.map((name) => {
      const code = readFileSync(join(DIST_ASSETS, name), 'utf8')
      const targets = [...code.matchAll(/(?:from|import)\s*["']\.\/([^"']+\.js)["']/g)].map(
        (match) => match[1],
      )
      return [name, new Set(targets)]
    }),
  )
  const cycles = []
  const done = new Set()
  const stack = []
  const visit = (name) => {
    const index = stack.indexOf(name)
    if (index >= 0) {
      cycles.push([...stack.slice(index), name].join(' -> '))
      return
    }
    if (done.has(name)) return
    stack.push(name)
    for (const target of imports.get(name) ?? []) visit(target)
    stack.pop()
    done.add(name)
  }
  for (const name of imports.keys()) visit(name)
  return cycles
}

const cycles = findChunkCycles(assets.map((asset) => asset.name))
if (cycles.length > 0) {
  console.error('Chunks that import each other (see manualChunks in vite.config.ts):')
  for (const cycle of cycles) console.error(`- ${cycle}`)
  process.exit(1)
}

// What every visit downloads before the app runs: the entry and the chunks it imports
// statically (transitively). 525 KB after audit Big win 11 (was 676 KB: interactjs, the colour
// picker and the editing tools were in it; the dialogs and studio panels followed during mount).
// 472 KB after Big win 30 (dialog handlers and the Guitar Pro readers became lazy).
// Raised to 520 KB with Big win 27 (503 KB used; 45 and 49 had already passed 500).
const STARTUP_BUDGET_KB = 520
// Chunks that must be loaded on demand; a static import from startup code pulls them in.
const LAZY_CHUNKS = [
  'ModalsContainer-',
  'studio-panels-',
  'dialog-handlers-',
  'dialog-shell-',
  'gp-import-',
  'zip-',
  'color-picker-',
  'editing-tools-',
  'drum-grid-',
  'sheet-view-',
  'amp-sim-',
  'tuner-',
  'listening-',
  'recording-',
  'RecordingModal-',
  'RecordingRow-',
  'RecordingRowWave-',
  'PerformanceMarks-',
  'ListenModal-',
  'print-',
  'notation-',
  'classicalNotation-',
  'songExport-',
  'musicXmlImport-',
  'midi-import-',
  'example-songs-',
  'jam-',
  'groove-library-',
  'grooves-',
  'GroovesModal-',
  'chord-sheet-',
  'SongSheetModal-',
  'library-',
  'account-api-',
  'LibraryModal-',
  'JamModal-',
  'song-builder-',
  'song-notation-',
  'arrange-',
  'arranger-',
  'arranger-view-',
  'chord-line-',
  'track-effects-',
  'ChordLineModal-',
  'track-insertion-',
  'ArrangeModal-',
  'TrackRowMenu-',
  'music-theory-',
  'writing-',
  'WritingModal-',
  'sharedSongView-',
  'SharedSongBanner-',
  'sharePreview-',
  'ShareModal-',
  'ReportShareModal-',
  'audio-export-',
  'AudioExportModal-',
  'video-export-',
  'VideoExportModal-',
  'tab-export-',
  'soundfont-',
  'offline-',
  'ReadOnlyBanner-',
  'NoteMenu-',
  'phone-shell-',
  'phone-tools-',
  'phone-playing-',
  'phone-home-',
  'phone-sheet-',
  'PhoneSheets-',
  'fretboard-',
]

function startupChunks(fileNames) {
  const entry = fileNames.find((name) => name.startsWith('index-'))
  const seen = new Set()
  const visit = (name) => {
    if (seen.has(name) || !fileNames.includes(name)) return
    seen.add(name)
    const code = readFileSync(join(DIST_ASSETS, name), 'utf8')
    // Static imports only: `import(` (dynamic) doesn't match.
    for (const match of code.matchAll(/(?:from|import)\s*["']\.\/([^"']+\.js)["']/g)) visit(match[1])
  }
  visit(entry)
  return [...seen]
}

const startup = startupChunks(assets.map((asset) => asset.name))
const startupBytes = startup.reduce((sum, name) => sum + assets.find((asset) => asset.name === name).bytes, 0)
const eagerLazy = startup.filter((name) => LAZY_CHUNKS.some((prefix) => name.startsWith(prefix)))
if (eagerLazy.length > 0 || startupBytes > STARTUP_BUDGET_KB * 1024) {
  if (eagerLazy.length > 0) console.error(`Lazy chunks loaded at startup: ${eagerLazy.join(', ')}`)
  console.error(
    `Startup JS: ${Math.round(startupBytes / 1024)} KB (limit ${STARTUP_BUDGET_KB} KB) in ${startup.join(', ')}`,
  )
  process.exit(1)
}

// Song from audio is a dev-server trial (withoutTrials in vite.config.ts): its model and
// WebAssembly (megabytes) would be in every visitor's offline copy.
const trialFiles = readdirSync(DIST_ASSETS).filter((name) =>
  /^(tfjs-|basic-?pitch|ort[.-]|onnx-worker|i?stft-worker)/i.test(name),
)
if (trialFiles.length > 0) {
  console.error(`Files of a dev-only trial in the build: ${trialFiles.join(', ')}`)
  process.exit(1)
}

if (process.exitCode === 1) process.exit(1)

console.log(
  `Bundle budgets passed for ${assets.length} JS assets; startup JS ${Math.round(startupBytes / 1024)} KB of ${STARTUP_BUDGET_KB} KB (${startupBytes} of ${STARTUP_BUDGET_KB * 1024} bytes) in ${startup.length} chunks.`,
)
