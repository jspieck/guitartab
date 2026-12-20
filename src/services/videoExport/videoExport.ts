import { toRaw } from 'vue'
import Song from '../../stores/song'
import { getPlaybackRate } from '../../stores/practiceState'
import { selectionState } from '../../stores/selectionState'
import { announce } from '../../stores/announcerState'
import { videoExportRunning, videoExportState } from '../../stores/videoExportState'
import Duration from '../../utils/duration'
import { isDrumTrack } from '../drumMixer'
import { currentLoopInterval } from '../editor/rangeSelection'
import { aborted, baseName, download, instrumentsReady } from '../audioExport/audioExport'
import { renderSongAudio } from '../audioExport/audioRender'
import { opusHead, preSkipOf } from '../audioExport/oggOpus'
import { buildRenderPlan, formatDuration, type RenderPlan } from '../audioExport/renderPlan'
import { frameLayout, type FrameLayout } from './frameLayout'
import { FrameRenderer, readFontFamily, readPalette, type DockSource, type SceneText } from './frameRenderer'
import { AUDIO_BITRATE, encodeAudio, FrameEncoder } from './mediaEncoders'
import { buildMp4 } from './mp4Writer'
import { SheetSource } from './sheetSource'
import { buildBeatTimeline, type TimelineBeat } from './videoTimeline'
import { codecsFor, VIDEO_SAMPLE_RATE, type CodecChoice, type VideoContainer } from './webCodecs'
import { buildWebm } from './webmWriter'

/**
 * File → Export video (Big win 45): a lesson video of the shown track. The audio is the
 * audio export's offline render; the picture is drawn frame by frame on a canvas (the sheet
 * scrolled to the playing row, the playhead, the fretboard), encoded with WebCodecs and
 * muxed here into MP4 (H.264 + AAC) or WebM (VP9 + Opus). One export at a time.
 */

export const FPS = 30
const KEY_FRAME_SECONDS = 2
const TITLE_SECONDS = 3
/** picture after the last note, while the sound rings out (the audio render's tail is cut at silence) */
const MIN_TAIL_SECONDS = 1

type Options = typeof videoExportState

let controller: AbortController | null = null

function setPhase(phase: typeof videoExportState.phase, message = ''): void {
  videoExportState.phase = phase
  videoExportState.progress = 0
  videoExportState.message = message
}

function cleanText(value: string | undefined, placeholder: string): string {
  const text = (value ?? '').trim()
  return text === placeholder ? '' : text
}

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']

function sceneText(trackId: number, plan: RenderPlan): SceneText {
  const description = Song.songDescription
  const track = Song.tracks[trackId]
  const details: string[] = []
  if (track?.name) details.push(track.name)
  if (track != null && !isDrumTrack(trackId)) {
    details.push(track.strings.map((pitch) => NOTE_NAMES[((pitch % 12) + 12) % 12]).join(' '))
    if (track.capo > 0) details.push(`Capo ${track.capo}`)
  }
  const bpm = plan.bars[0]?.bpm ?? Song.bpm
  if (bpm > 0) details.push(`${Math.round(bpm)} BPM`)
  return {
    title: cleanText(description.title, '[Title]') || 'Untitled',
    artist: cleanText(description.artist, '[Artist]') || cleanText(description.author, '[Author]'),
    details: details.join('  ·  '),
  }
}

function dockSource(trackId: number, voiceId: number): DockSource | null {
  if (isDrumTrack(trackId)) return null
  const track = Song.tracks[trackId]
  const measures = toRaw(Song.measures[trackId]) ?? []
  let highest = 0
  for (const voices of measures) {
    for (const beat of voices?.[voiceId] ?? []) {
      Array.from(beat.notes ?? [], (note) => {
        if (note?.fret != null && note.fret > highest) highest = note.fret
      })
    }
  }
  return {
    song: { measures, strings: track.strings, capo: track.capo },
    voiceId,
    highestFret: highest + track.capo,
  }
}

function renderPlanFor(options: Options): RenderPlan {
  return buildRenderPlan(toRaw(Song.measureMeta), {
    range: options.range,
    loop: options.range === 'loop' ? currentLoopInterval() : null,
    unrollRepeats: options.unrollRepeats,
    countIn: options.countIn,
    playbackRate: options.practiceSpeed ? getPlaybackRate() : 1,
    songBpm: Song.bpm,
  })
}

function timeline(plan: RenderPlan, sheet: SheetSource, offset: number): TimelineBeat[] {
  const { trackId, voiceId } = sheet
  return buildBeatTimeline(
    plan,
    (blockId) =>
      (toRaw(Song.measures[trackId]?.[blockId]?.[voiceId]) ?? []).map(
        (beat) => Duration.getDurationOfNote(beat, false) / 64,
      ),
    offset,
  )
}

async function loadFonts(family: string): Promise<void> {
  try {
    await Promise.all(['400', '600', '700'].map((weight) => document.fonts.load(`${weight} 24px ${family}`)))
  } catch {
    // canvas falls back to another font
  }
}

interface Scene {
  layout: FrameLayout
  renderer: FrameRenderer
  beats: TimelineBeat[]
  titleSeconds: number
}

function buildScene(
  options: Options,
  sheet: SheetSource,
  plan: RenderPlan,
  duration: (titleSeconds: number) => number,
): Scene {
  const dock = options.dock ? dockSource(sheet.trackId, sheet.voiceId) : null
  const layout = frameLayout(options.aspect, options.quality, dock != null)
  const titleSeconds = options.titleCard ? TITLE_SECONDS : 0
  const beats = timeline(plan, sheet, titleSeconds)
  const renderer = new FrameRenderer(
    layout,
    sheet,
    beats,
    sceneText(sheet.trackId, plan),
    {
      titleSeconds,
      watermark: options.watermark,
      duration: duration(titleSeconds),
      portrait: options.aspect === 'portrait',
    },
    readPalette(),
    readFontFamily(),
    dock,
  )
  return { layout, renderer, beats, titleSeconds }
}

function frameCanvas(layout: FrameLayout): { canvas: HTMLCanvasElement; context: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas')
  canvas.width = layout.width
  canvas.height = layout.height
  const context = canvas.getContext('2d', { alpha: false })
  if (context == null) throw new Error('No canvas to draw on.')
  return { canvas, context }
}

/** The file formats this browser can make at the chosen size. */
export async function availableFormats(
  aspect: Options['aspect'],
  quality: Options['quality'],
): Promise<Record<VideoContainer, CodecChoice | null>> {
  const { width, height } = frameLayout(aspect, quality, false)
  const [mp4, webm] = await Promise.all([codecsFor('mp4', width, height), codecsFor('webm', width, height)])
  return { mp4, webm }
}

// --- preview -------------------------------------------------------------------------------

let previewSheet: SheetSource | null = null

/**
 * Draws one frame of the video as the options stand into `canvas` (its size is set): the
 * cursor's bar playing, or the title card with `titleCard`. False when there is no sheet.
 */
export async function drawVideoPreview(canvas: HTMLCanvasElement, showTitleCard = false): Promise<boolean> {
  const options = { ...videoExportState }
  previewSheet ??= await SheetSource.create()
  const sheet = previewSheet
  if (sheet == null) return false
  await loadFonts(readFontFamily())
  const plan = renderPlanFor(options)
  const scene = buildScene(options, sheet, plan, (title) => title + plan.duration)
  const cursorBlock = selectionState.cursor.blockId
  const first = scene.beats.find((beat) => beat.blockId >= cursorBlock) ?? scene.beats[0]
  const time =
    showTitleCard && scene.titleSeconds > 0
      ? 0
      : first != null
        ? first.time + (first.end - first.time) * 0.5
        : scene.titleSeconds
  canvas.width = scene.layout.width
  canvas.height = scene.layout.height
  await scene.renderer.prepare(time)
  const context = canvas.getContext('2d', { alpha: false })
  if (context == null) return false
  scene.renderer.draw(context, time, true)
  return true
}

/** Forgets the preview's sheet (the dialog closed, or the song changed). */
export function releaseVideoPreview(): void {
  previewSheet?.release()
  previewSheet = null
}

// --- export --------------------------------------------------------------------------------

function withSilence(channels: Float32Array[], before: number, after: number): Float32Array[] {
  return channels.map((data) => {
    const out = new Float32Array(before + data.length + after)
    out.set(data, before)
    return out
  })
}

function reportFailure(error: unknown): void {
  if (error instanceof DOMException && error.name === 'AbortError') {
    setPhase('idle', 'Export cancelled.')
    return
  }
  console.error('Video export failed', error)
  setPhase('failed', `The export failed: ${error instanceof Error ? error.message : String(error)}`)
}

function mux(
  choice: CodecChoice,
  layout: FrameLayout,
  video: Awaited<ReturnType<FrameEncoder['finish']>>,
  audio: Awaited<ReturnType<typeof encodeAudio>>,
): Uint8Array {
  const preSkip = preSkipOf(audio.description) ?? 312
  if (choice.container === 'mp4') {
    if (video.description == null) throw new Error('The video encoder gave no H.264 description.')
    return buildMp4(
      { width: layout.width, height: layout.height, avcC: video.description, samples: video.samples },
      {
        codec: choice.audio,
        sampleRate: VIDEO_SAMPLE_RATE,
        channels: 2,
        description: choice.audio === 'aac' ? audio.description : null,
        preSkip,
        samples: audio.samples,
      },
      AUDIO_BITRATE,
    )
  }
  return buildWebm(
    {
      codec: choice.videoKind === 'vp8' ? 'vp8' : 'vp9',
      width: layout.width,
      height: layout.height,
      samples: video.samples,
    },
    {
      sampleRate: VIDEO_SAMPLE_RATE,
      channels: 2,
      opusHead: opusHead({ channels: 2, preSkip, inputSampleRate: VIDEO_SAMPLE_RATE }),
      codecDelay: Math.round((preSkip / VIDEO_SAMPLE_RATE) * 1e9),
      samples: audio.samples,
    },
  )
}

async function renderFrames(
  scene: Scene,
  choice: CodecChoice,
  frames: number,
  signal: AbortSignal,
): Promise<Awaited<ReturnType<FrameEncoder['finish']>>> {
  const { layout, renderer } = scene
  const { canvas, context } = frameCanvas(layout)
  const pixels = layout.width * layout.height
  const encoder = new FrameEncoder(
    {
      codec: choice.video,
      width: layout.width,
      height: layout.height,
      bitrate: pixels > 1280 * 720 ? 6_000_000 : 3_500_000,
      framerate: FPS,
      latencyMode: 'quality',
      ...(choice.videoKind === 'avc' ? { avc: { format: 'avc' as const } } : {}),
    },
    1_000_000 / FPS,
  )
  try {
    for (let index = 0; index < frames; index += 1) {
      signal.throwIfAborted()
      const time = index / FPS
      await renderer.prepare(time)
      renderer.draw(context, time, index === 0)
      await encoder.add(
        canvas,
        Math.round((index * 1_000_000) / FPS),
        index % (KEY_FRAME_SECONDS * FPS) === 0,
      )
      if (index % 15 === 0) videoExportState.progress = index / frames
    }
    return await encoder.finish()
  } finally {
    encoder.close()
    renderer.release()
  }
}

export async function startVideoExport(): Promise<void> {
  if (videoExportRunning()) return
  const options = { ...videoExportState }
  const loop = options.range === 'loop' ? currentLoopInterval() : null
  if (options.range === 'loop' && loop == null) {
    setPhase('failed', 'Set a loop first, or export the whole song.')
    return
  }
  controller = new AbortController()
  const { signal } = controller
  let sheet: SheetSource | null = null
  try {
    const { width, height } = frameLayout(options.aspect, options.quality, false)
    const choice = await codecsFor(options.container, width, height)
    if (choice == null) throw new Error(`This browser can't make ${options.container.toUpperCase()} videos.`)
    setPhase('waiting', 'Waiting for the instruments…')
    await Promise.race([instrumentsReady(), aborted(signal)])
    setPhase('waiting', 'Preparing the sheet…')
    sheet = await SheetSource.create()
    if (sheet == null) throw new Error('There is no tab to film.')
    await loadFonts(readFontFamily())

    setPhase('audio')
    const plan = renderPlanFor(options)
    const audio = await renderSongAudio({
      range: options.range,
      loop,
      unrollRepeats: options.unrollRepeats,
      metronome: options.metronome,
      countIn: options.countIn,
      playbackRate: options.practiceSpeed ? getPlaybackRate() : 1,
      sampleRate: VIDEO_SAMPLE_RATE,
      signal,
      onProgress: (fraction) => (videoExportState.progress = fraction * 0.8),
    })
    const titleSeconds = options.titleCard ? TITLE_SECONDS : 0
    const soundSeconds = Math.max(
      audio.channels[0].length / VIDEO_SAMPLE_RATE,
      plan.duration + MIN_TAIL_SECONDS,
    )
    const frames = Math.ceil((titleSeconds + soundSeconds) * FPS)
    const duration = frames / FPS
    const before = Math.round(titleSeconds * VIDEO_SAMPLE_RATE)
    const after = Math.max(0, Math.round(duration * VIDEO_SAMPLE_RATE) - before - audio.channels[0].length)
    const encodedAudio = await encodeAudio(withSilence(audio.channels, before, after), choice.audio, {
      signal,
      onProgress: (fraction) => (videoExportState.progress = 0.8 + fraction * 0.2),
    })

    setPhase('frames')
    const scene = buildScene(options, sheet, plan, () => duration)
    const video = await renderFrames(scene, choice, frames, signal)
    const bytes = mux(choice, scene.layout, video, encodedAudio)
    const suffix = options.range === 'loop' ? ' (loop)' : ''
    const portrait = options.aspect === 'portrait' ? ' (portrait)' : ''
    const mp4 = choice.container === 'mp4'
    download(
      bytes,
      `${baseName()}${suffix}${portrait}.${mp4 ? 'mp4' : 'webm'}`,
      mp4 ? 'video/mp4' : 'video/webm',
    )
    const size = (bytes.length / (1024 * 1024)).toFixed(1)
    setPhase('done', `Saved ${formatDuration(duration)} of video (${size} MB).`)
    announce('Video export finished')
  } catch (error) {
    reportFailure(error)
  } finally {
    sheet?.release()
    controller = null
  }
}

export function cancelVideoExport(): void {
  controller?.abort()
}
