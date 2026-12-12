import { toRaw, watch, type WatchStopHandle } from 'vue'
import Song from '../../stores/song'
import Settings from '../../stores/settingsState'
import { announce } from '../../stores/announcerState'
import { listeningHooks, listeningMarks, noBeatHook, type BeatMark } from '../../stores/listeningMarksState'
import { listeningState, type PassResult } from '../../stores/listeningState'
import { playbackTransportState } from '../../stores/playbackTransportState'
import { PLAYBACK_RATE_MIN, practiceState, setPlaybackRate } from '../../stores/practiceState'
import { selectionState } from '../../stores/selectionState'
import { sectionAt } from '../../utils/markerSections'
import { measureLatency, playedOnset, type HeardNote } from '../../utils/noteDetection'
import {
  DEFAULT_SCORING,
  expectedPitches,
  judgeBeats,
  listeningTrainerStep,
  pitchesMatch,
  summarize,
  summarizeBy,
  type BeatJudgement,
  type ExpectedBeat,
  type PlayedOnset,
  type ScoringOptions,
} from '../../utils/performanceScore'
import { midiToFrequency, noteName } from '../../utils/pitchDetection'
import { typedEventBus } from '../../utils/typedEventBus'
import { audioGraph } from '../audio/audioGraph'
import { metronome } from '../audio/metronome'
import { isDrumTrack } from '../drumMixer'
import { currentLoopInterval } from '../editor/rangeSelection'
import { refreshMidiDevices, setMidiMessageHandler } from '../midi/devices'
import liveInput from '../midi/liveInput'
import playback from '../playback'
import { nextBeat, type BeatPosition } from '../practiceDock'
import { MicrophoneError, openMicrophone, type MicInput } from './micInput'

/**
 * Listening (Big win 37): the app hears the player (microphone or MIDI) and scores the shown
 * track's part.
 *
 * - Play along: the scheduler reports every beat of the part with the audio time it sounds
 *   (`listeningHooks.beat`); what the player played is matched against it
 *   (`utils/performanceScore.ts`) a moment after each beat, and the beat's mark on the tab
 *   turns green, amber or red. A loop pass is scored as a whole (and per marker section);
 *   with the listening trainer the speed goes up after a good pass and down after two bad
 *   ones. Playback leaves the part out (`listeningHooks.mutedTrack`) unless asked not to.
 * - Wait mode: no playback; the cursor waits on each beat with notes until they are played.
 *
 * The microphone is open only while listening is on.
 */

/** A pass of the part: one time through the loop, or the whole run without one. */
interface Pass {
  index: number
  expected: ExpectedBeat[]
  rate: number
  /** the next pass began or playback stopped: score it once its last beat is judged */
  ending: boolean
}

let mic: MicInput | null = null
let onsets: PlayedOnset[] = []
/** onsets a scored pass matched: the next pass's first beat mustn't take them again */
const claimed = new WeakSet<PlayedOnset>()
let passes: Pass[] = []
let passCount = 0
let badPasses = 0
let lastBeat: { blockId: number; sequenceIndex: number } | null = null
let timer: ReturnType<typeof setInterval> | null = null
let stopWatching: WatchStopHandle | null = null
let calibrationTap: ((time: number) => void) | null = null
const heldKeys = new Set<number>()
let waitTarget: (BeatPosition & { pitches: number[]; tries: number }) | null = null

const REFRESH_MS = 100
/** MIDI notes this close together are one chord */
const MIDI_CHORD_SPREAD = 0.05

function part() {
  const trackId = Song.currentTrackId
  const voiceId = Song.currentVoiceId
  const track = Song.tracks[trackId]
  return {
    trackId,
    voiceId,
    tuning: (track?.strings ?? []).slice(0, track?.numStrings ?? track?.strings.length ?? 0),
    capo: track?.capo ?? 0,
  }
}

function scoringOptions(): ScoringOptions {
  return { ...DEFAULT_SCORING, octaveTolerant: listeningState.settings.input === 'microphone' }
}

/** The pitches to play on a beat of the shown part; null: nothing (a rest, ties). */
function beatPitches(blockId: number, beatId: number): number[] | null {
  const { trackId, voiceId, tuning, capo } = part()
  const beat = Song.measures[trackId]?.[blockId]?.[voiceId]?.[beatId]
  const drums = isDrumTrack(trackId)
  return expectedPitches(beat == null ? null : toRaw(beat), tuning, capo, {
    drums,
    // a microphone can't tell drum pieces apart: any hit counts
    pitched: listeningState.settings.input === 'midi' || !drums,
  })
}

/** Seconds from a sound being scheduled to its echo through the microphone being captured. */
function microphoneLatency(): number {
  const measured = listeningState.settings.latencyMs
  if (measured != null) return measured / 1000
  const context = audioGraph.context
  return (context.outputLatency || context.baseLatency || 0) + 0.01
}

// ----- marks on the tab

function markKey(blockId: number): string {
  const { trackId, voiceId } = part()
  return `${trackId}:${voiceId}:${blockId}`
}

function readMark(blockId: number, beatId: number): BeatMark | undefined {
  return listeningMarks.bars[markKey(blockId)]?.[beatId]
}

function setMark(blockId: number, beatId: number, mark: BeatMark): void {
  const old = readMark(blockId, beatId)
  if (old && old.verdict === mark.verdict && old.offsetMs === mark.offsetMs && !!old.stale === !!mark.stale)
    return
  ;(listeningMarks.bars[markKey(blockId)] ??= {})[beatId] = mark
}

export function clearMarks(): void {
  listeningMarks.bars = {}
}

// ----- what was heard

function describeNotes(pitches: readonly number[]): string {
  const names = [...new Set(pitches.map((pitch) => noteName(pitch)))]
  return names.length > 1 ? `chord ${names.join(' ')}` : (names[0] ?? '')
}

function describeHeard(heard: HeardNote): string {
  if (heard.notes.length > 1)
    return `chord ${[...new Set(heard.notes.map((pitch) => noteName(pitch).replace(/-?\d+$/, '')))].join(' ')}`
  if (heard.notes.length === 1) return noteName(heard.notes[0])
  return heard.pitch == null ? 'a sound without a clear pitch' : noteName(heard.pitch)
}

/** A note the microphone heard, at absolute frame `frame`. */
export function handleHeardNote(frame: number, heard: HeardNote): void {
  const time = frame / audioGraph.context.sampleRate
  if (calibrationTap != null) {
    calibrationTap(time)
    return
  }
  listeningState.heard = describeHeard(heard)
  handleOnset(playedOnset(time - microphoneLatency(), heard))
}

/** AudioContext time (as heard from the speakers) of a MIDI event's time stamp. */
function midiEventTime(timeStamp: number): number {
  const context = audioGraph.context
  const at = timeStamp > 0 ? timeStamp : performance.now()
  const output = context.getOutputTimestamp?.()
  if (output?.contextTime != null && output.performanceTime) {
    return output.contextTime + (at - output.performanceTime) / 1000
  }
  return (
    context.currentTime -
    (performance.now() - at) / 1000 -
    (context.outputLatency || context.baseLatency || 0)
  )
}

export function handleMidiMessage(event: Pick<WebMidi.MIDIMessageEvent, 'data' | 'timeStamp'>): void {
  if (!listeningState.active) return
  const [status, pitch, velocity] = event.data
  const command = status >> 4
  if (command === 8 || (command === 9 && velocity === 0)) {
    heldKeys.delete(pitch)
    return
  }
  if (command !== 9) return
  heldKeys.add(pitch)
  listeningState.heard = describeNotes([...heldKeys])
  const time = midiEventTime(event.timeStamp)
  if (listeningState.settings.mode === 'wait') {
    tryWaitTarget({ time, pitches: [...heldKeys] }, true)
    return
  }
  const last = onsets[onsets.length - 1]
  if (last != null && last.chroma == null && Math.abs(time - last.time) <= MIDI_CHORD_SPREAD) {
    last.pitches = [...new Set([...last.pitches, pitch])]
  } else handleOnset({ time, pitches: [pitch] })
}

/** Something the player played, at audio time `onset.time` (latency already off). */
export function handleOnset(onset: PlayedOnset): void {
  if (!listeningState.active) return
  if (listeningState.settings.mode === 'wait') tryWaitTarget(onset, false)
  else if (Settings.songPlaying) onsets.push(onset)
}

// ----- play along

function startPass(): void {
  // a loop over rests only: the open pass stays the same pass
  const open = passes[passes.length - 1]
  if (open != null && !open.ending && open.expected.length === 0) return
  for (const pass of passes) pass.ending = true
  passCount += 1
  passes.push({ index: passCount, expected: [], rate: practiceState.playbackRate, ending: false })
  listeningState.pass = passCount
  listeningState.current = null
}

/** The scheduler queued a beat of the shown part (`listeningHooks.beat`). */
export function handleScheduledBeat(
  blockId: number,
  beatId: number,
  time: number,
  sequenceIndex: number,
): void {
  if (listeningState.settings.mode !== 'play') return
  const loop = currentLoopInterval()
  // the loop starts over: a new pass
  if (
    lastBeat != null &&
    loop != null &&
    lastBeat.blockId === loop.endBlock &&
    blockId === loop.startBlock &&
    sequenceIndex !== lastBeat.sequenceIndex
  ) {
    startPass()
  }
  lastBeat = { blockId, sequenceIndex }
  const pitches = beatPitches(blockId, beatId)
  if (pitches == null) return
  if (passes.length === 0 || passes[passes.length - 1].ending) startPass()
  passes[passes.length - 1].expected.push({
    id: `${sequenceIndex}:${blockId}:${beatId}`,
    blockId,
    beatId,
    time,
    pitches,
  })
  // last pass's mark fades until this pass judges the beat
  const old = readMark(blockId, beatId)
  if (old != null && !old.stale) setMark(blockId, beatId, { ...old, stale: true })
}

/** Seconds after a beat until it is judged: late onsets, and the microphone's analysis, have to arrive. */
function judgeDelay(): number {
  return scoringOptions().lateWindow + (listeningState.settings.input === 'microphone' ? 0.35 : 0.05)
}

function onsetsAround(expected: readonly ExpectedBeat[]): PlayedOnset[] {
  if (expected.length === 0) return []
  const window = scoringOptions().lateWindow
  const from = expected[0].time - window
  const to = expected[expected.length - 1].time + window
  return onsets.filter((onset) => onset.time >= from && onset.time <= to && !claimed.has(onset))
}

function sectionText(blockId: number): string | null {
  return sectionAt(Song.measureMeta, blockId)?.text ?? null
}

function claimOnsets(pass: Pass, judgements: readonly BeatJudgement[]): void {
  const times = new Map(pass.expected.map((beat) => [beat.id, beat.time]))
  for (const { id, offsetMs } of judgements) {
    const time = times.get(id)
    if (time == null || offsetMs == null) continue
    const played = time + offsetMs / 1000
    const onset = onsets.find((candidate) => Math.abs(candidate.time - played) < 0.002)
    if (onset != null) claimed.add(onset)
  }
}

function finishPass(pass: Pass, judgements: BeatJudgement[], stillPlaying: boolean): void {
  passes = passes.filter((open) => open !== pass)
  if (judgements.length === 0) return
  claimOnsets(pass, judgements)
  const summary = summarize(judgements)
  const sections = summarizeBy(judgements, (judgement) => sectionText(judgement.blockId)).map(
    ({ key, summary }) => ({
      text: String(key),
      summary,
    }),
  )
  const result: PassResult = { pass: pass.index, summary, rate: pass.rate, sections }
  listeningState.passes = [result, ...listeningState.passes].slice(0, 12)
  const percent = Math.round((summary.accuracy ?? 0) * 100)
  let speedText = ''
  if (listeningState.settings.trainer && stillPlaying) {
    const step = listeningTrainerStep(practiceState.playbackRate, summary.accuracy, badPasses, {
      targetAccuracy: listeningState.settings.targetAccuracy,
      step: practiceState.trainerStep,
      maxRate: practiceState.trainerTarget,
      minRate: PLAYBACK_RATE_MIN,
    })
    badPasses = step.badPasses
    if (step.rate !== practiceState.playbackRate) {
      speedText = `, ${step.rate > practiceState.playbackRate ? 'faster' : 'slower'}: ${Math.round(step.rate * 100)} %`
      setPlaybackRate(step.rate)
    }
  }
  announce(`Pass ${pass.index}: ${percent} %${speedText}`)
}

/** What playback does for listening: leave the part out, run the trainer. */
function syncHooks(): void {
  const { active, settings } = listeningState
  const playing = active && settings.mode === 'play'
  listeningHooks.trainer = playing && settings.trainer
  listeningHooks.mutedTrack = playing && settings.muteOwnPart ? Song.currentTrackId : -1
}

/** Judges a pass's beats that are due, marks them, and scores the pass once it is over. */
function judgePass(pass: Pass, now: number): void {
  const judgements = judgeBeats(pass.expected, onsetsAround(pass.expected), scoringOptions())
  const delay = judgeDelay()
  const due = judgements.filter((_, index) => pass.expected[index].time + delay <= now)
  for (const judgement of due) {
    setMark(judgement.blockId, judgement.beatId, { verdict: judgement.verdict, offsetMs: judgement.offsetMs })
  }
  if (pass === passes[passes.length - 1]) listeningState.current = due.length > 0 ? summarize(due) : null
  if (pass.ending && due.length === judgements.length) finishPass(pass, judgements, Settings.songPlaying)
}

/** Judges what is due, updates the marks and the live score, and scores passes that are over. */
export function refreshListening(now = audioGraph.context.currentTime): void {
  listeningState.level = mic?.level() ?? 0
  syncHooks()
  for (const pass of [...passes]) judgePass(pass, now)
  // keep the onsets the open passes may still need
  const oldest = passes[0]?.expected[0]?.time ?? now
  onsets = onsets.filter((onset) => onset.time >= Math.min(oldest, now) - 1)
}

function onPlaybackChange(playing: boolean): void {
  if (listeningState.settings.mode !== 'play') return
  if (playing) {
    passes = []
    onsets = []
    lastBeat = null
    return
  }
  for (const pass of passes) pass.ending = true
}

// ----- wait mode

function waitSong() {
  const { trackId, tuning, capo } = part()
  return { measures: Song.measures[trackId] ?? [], strings: tuning, capo }
}

/** The beat after `at` in the part, in bar order; at the loop's end, its start. */
function followingBeat(at: BeatPosition): BeatPosition | null {
  const loop = currentLoopInterval()
  if (loop != null && at.blockId === loop.endBlock && at.beatId >= loop.endBeat) {
    return { blockId: loop.startBlock, beatId: loop.startBeat }
  }
  return nextBeat(waitSong(), Song.currentVoiceId, at, loop)
}

/** The first beat with notes from `at` on (`at` itself included). */
function beatToPlayFrom(at: BeatPosition | null): (BeatPosition & { pitches: number[] }) | null {
  let position = at
  // a song (or loop) without a single note would go round for ever
  for (let steps = 0; position != null && steps < 20_000; steps += 1) {
    const pitches = beatPitches(position.blockId, position.beatId)
    if (pitches != null) return { ...position, pitches }
    position = followingBeat(position)
  }
  return null
}

function setWaitTarget(target: (BeatPosition & { pitches: number[] }) | null): void {
  if (waitTarget != null && readMark(waitTarget.blockId, waitTarget.beatId)?.verdict === 'waiting') {
    delete listeningMarks.bars[markKey(waitTarget.blockId)]?.[waitTarget.beatId]
  }
  if (target == null) {
    waitTarget = null
    listeningState.wait.target = ''
    listeningState.wait.finished = true
    const { done, firstTry } = listeningState.wait
    announce(`Done: ${firstTry} of ${done} beats right the first time`)
    return
  }
  waitTarget = { ...target, tries: 0 }
  setMark(target.blockId, target.beatId, { verdict: 'waiting', offsetMs: null })
  const { trackId, voiceId } = part()
  const beat = Song.measures[trackId]?.[target.blockId]?.[voiceId]?.[target.beatId]
  const string = beat?.notes?.findIndex((note) => note != null && !note.tied) ?? -1
  typedEventBus.emit('navigation.setClickedPos', {
    trackId,
    voiceId,
    blockId: target.blockId,
    beatId: target.beatId,
    string: string >= 0 ? string : selectionState.cursor.string,
  })
  listeningState.wait.target = target.pitches.length > 0 ? describeNotes(target.pitches) : 'any note'
}

/** `fromMidi`: held keys that are all part of the chord are a chord still being pressed, not a try. */
function tryWaitTarget(onset: PlayedOnset, fromMidi: boolean): void {
  const target = waitTarget
  if (target == null) return
  if (pitchesMatch(target.pitches, onset, scoringOptions())) {
    setMark(target.blockId, target.beatId, {
      verdict: target.tries === 0 ? 'hit' : 'retried',
      offsetMs: null,
    })
    listeningState.wait.done += 1
    if (target.tries === 0) listeningState.wait.firstTry += 1
    const next = followingBeat(target)
    // back at the loop's start: last time round's marks fade
    if (
      next != null &&
      (next.blockId < target.blockId || (next.blockId === target.blockId && next.beatId <= target.beatId))
    ) {
      for (const bar of Object.values(listeningMarks.bars)) {
        for (const mark of Object.values(bar)) mark.stale = true
      }
    }
    setWaitTarget(beatToPlayFrom(next))
    return
  }
  if (fromMidi && onset.pitches.every((pitch) => target.pitches.includes(pitch))) return
  target.tries += 1
  setMark(target.blockId, target.beatId, { verdict: 'wrong', offsetMs: null })
}

// ----- start and stop

/** Lowest frequency to listen for: a little under the track's low string. */
function lowestFrequency(): number {
  const { tuning, capo } = part()
  const lowest = tuning.length > 0 ? Math.min(...tuning) + capo : 40
  return Math.max(30, midiToFrequency(lowest - 3))
}

export async function startListening(): Promise<void> {
  if (listeningState.active || listeningState.starting) return
  listeningState.starting = true
  listeningState.error = ''
  // passes number on from the history shown (1 again after Clear)
  passCount = listeningState.passes[0]?.pass ?? 0
  try {
    await audioGraph.ensureContextRunning()
    if (listeningState.settings.input === 'microphone') {
      mic = await openMicrophone(audioGraph.context, handleHeardNote, lowestFrequency())
    } else {
      // (the device list follows; a permission prompt mustn't hold up the start)
      void refreshMidiDevices()
      setMidiMessageHandler((event) => {
        liveInput.onMidiMessage(event)
        handleMidiMessage(event)
      })
    }
  } catch (error) {
    listeningState.error = error instanceof MicrophoneError ? error.message : 'The input couldn’t be started.'
    listeningState.starting = false
    return
  }
  listeningState.starting = false
  listeningState.active = true
  listeningState.heard = ''
  listeningState.current = null
  listeningMarks.shown = true
  clearMarks()
  passes = []
  onsets = []
  lastBeat = null
  badPasses = 0
  heldKeys.clear()
  listeningHooks.beat = handleScheduledBeat
  stopWatching = watch(() => playbackTransportState.isPlaying, onPlaybackChange)
  timer = setInterval(() => refreshListening(), REFRESH_MS)
  refreshListening()

  if (listeningState.settings.mode === 'wait') {
    if (Settings.songPlaying) playback.stop()
    listeningState.wait = { target: '', done: 0, firstTry: 0, finished: false }
    const { blockId, beatId } = selectionState.cursor
    setWaitTarget(beatToPlayFrom({ blockId, beatId }))
  } else if (!Settings.songPlaying) {
    playback.togglePlayback()
  }
}

/**
 * Stopping cuts the open passes short: score only the beats that had come (the scheduler
 * queues 0.4 s ahead), and drop a later pass the player had not started on, so a stop just
 * after the loop wrapped doesn't headline a 0 % pass.
 */
function scoreCutPasses(now: number): void {
  for (const pass of [...passes]) {
    const expected = pass.expected.filter((beat) => beat.time <= now)
    const played = onsetsAround(expected)
    const abandoned = pass.index > 1 && played.length === 0
    finishPass(pass, abandoned ? [] : judgeBeats(expected, played, scoringOptions()), false)
  }
}

export function stopListening(): void {
  if (!listeningState.active && !listeningState.starting) return
  if (listeningState.settings.mode === 'play' && Settings.songPlaying) playback.stop()
  scoreCutPasses(audioGraph.context.currentTime)
  if (waitTarget != null && readMark(waitTarget.blockId, waitTarget.beatId)?.verdict === 'waiting') {
    delete listeningMarks.bars[markKey(waitTarget.blockId)]?.[waitTarget.beatId]
  }
  waitTarget = null
  mic?.close()
  mic = null
  if (listeningState.settings.input === 'midi')
    setMidiMessageHandler((event) => liveInput.onMidiMessage(event))
  if (timer != null) clearInterval(timer)
  timer = null
  stopWatching?.()
  stopWatching = null
  listeningHooks.beat = noBeatHook
  listeningHooks.trainer = false
  listeningHooks.mutedTrack = -1
  listeningState.active = false
  listeningState.level = 0
  passes = []
  onsets = []
}

/** The dialog closed: stop, and take the marks off the tab. */
export function endListening(): void {
  stopListening()
  listeningMarks.shown = false
  clearMarks()
}

/**
 * The latency test: eight clicks through the speakers; the microphone hears them (or the
 * player, with headphones, plays a muted string on each). The median delay is the round
 * trip that is taken off every heard note.
 */
export async function testLatency(): Promise<void> {
  if (listeningState.calibrating) return
  const ownMicrophone = mic == null
  listeningState.calibrationMessage = ''
  try {
    await audioGraph.ensureContextRunning()
    mic ??= await openMicrophone(audioGraph.context, handleHeardNote, lowestFrequency())
  } catch (error) {
    listeningState.calibrationMessage = error instanceof MicrophoneError ? error.message : 'No microphone.'
    return
  }
  listeningState.calibrating = true
  listeningState.calibrationMessage = 'Listening for 8 clicks…'
  const context = audioGraph.context
  const clicks = Array.from({ length: 8 }, (_, index) => context.currentTime + 0.6 + index * 0.5)
  clicks.forEach((time, index) => metronome.playClick(time, index === 0))
  const heard: number[] = []
  calibrationTap = (time) => heard.push(time)
  await new Promise((resolve) =>
    setTimeout(resolve, (clicks[clicks.length - 1] - context.currentTime + 0.9) * 1000),
  )
  calibrationTap = null
  if (ownMicrophone && !listeningState.active) {
    mic?.close()
    mic = null
  }
  listeningState.calibrating = false
  const latency = measureLatency(clicks, heard)
  if (latency == null) {
    const found = clicks.filter((click) =>
      heard.some((time) => time >= click - 0.01 && time <= click + 0.45),
    ).length
    listeningState.calibrationMessage = `Heard ${found} of 8 clicks. Turn the speakers up, or with headphones play a muted string on each click.`
    return
  }
  listeningState.settings.latencyMs = Math.round(latency * 1000)
  listeningState.calibrationMessage = `Latency: ${listeningState.settings.latencyMs} ms`
}

/** What tests look at: the expected beats of the open passes. */
export function openPasses(): readonly { index: number; expected: readonly ExpectedBeat[] }[] {
  return passes
}
