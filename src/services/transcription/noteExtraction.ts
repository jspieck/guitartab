/**
 * From Basic Pitch's output to notes. The model gives, per frame (256 samples at 22,050 Hz) and
 * piano key, how likely the key sounds (`frames`) and starts (`onsets`). `extractNotes` follows
 * the note creation of Spotify's basic-pitch-ts (`outputToNotesPoly`, Apache-2.0) without its
 * last pass (it adds notes that have no onset, which on guitar were mostly wrong), then drops
 * overtones heard as notes. Pure.
 */

export const MODEL_SAMPLE_RATE = 22050
/** Samples per frame. */
export const FRAME_HOP = 256
/** Samples the model takes at a time. */
export const WINDOW_SAMPLES = 2 * MODEL_SAMPLE_RATE - FRAME_HOP
/** Frames cut from each end of a window's output (windows overlap by twice that). */
export const TRIM_FRAMES = 15
/** Samples from one window to the next. */
export const WINDOW_HOP = WINDOW_SAMPLES - 2 * TRIM_FRAMES * FRAME_HOP
/** Frames a window's output has, and how many of them are kept. */
export const WINDOW_FRAMES = 172
export const KEPT_FRAMES = WINDOW_FRAMES - 2 * TRIM_FRAMES
export const KEYS = 88
/** MIDI pitch of the first key. */
export const LOWEST_KEY = 21

export interface HeardNote {
  /** seconds */
  start: number
  end: number
  /** MIDI pitch */
  pitch: number
  /** how clearly it is heard, 0…1 (the mean frame probability) */
  level: number
}

/** The model's output for a whole recording, `KEYS` values per frame. */
export interface Activations {
  frames: Float32Array
  onsets: Float32Array
}

export interface ExtractionOptions {
  /** playable range (MIDI pitches) */
  lowest: number
  highest: number
  /** how likely a note start must be, 0…1: lower finds more notes and more wrong ones */
  onset: number
}

/** Below this a key no longer sounds. */
const FRAME_THRESHOLD = 0.4
/** Notes this short or shorter (frames, about 0.1 s) are dropped. */
const SHORTEST_NOTE = 8
/** Frames a note may dip below the threshold without ending. */
const DIP_FRAMES = 11
/** Where a string's overtones lie above it (semitones): octave, twelfth, two octaves… */
const OVERTONES = new Set([12, 19, 24, 28, 31])
/** An overtone is quieter than its note: at this share of its level or more it is a real note. */
const OVERTONE_LEVEL = 0.85

/** The time of a frame: every window's kept frames start `WINDOW_HOP` samples after the last one's. */
export function frameTime(frame: number): number {
  const window = Math.floor(frame / KEPT_FRAMES)
  return (window * WINDOW_HOP + (frame - window * KEPT_FRAMES) * FRAME_HOP) / MODEL_SAMPLE_RATE
}

/** The onsets, raised where a key's level jumps (repeated notes the onset output misses). */
function withInferredOnsets({ frames, onsets }: Activations): Float32Array {
  const jumps = new Float32Array(frames.length)
  let highestOnset = 0
  let highestJump = 0
  for (const value of onsets) if (value > highestOnset) highestOnset = value
  for (let i = 2 * KEYS; i < frames.length; i += 1) {
    const jump = Math.min(frames[i] - frames[i - KEYS], frames[i] - frames[i - 2 * KEYS])
    if (jump <= 0) continue
    jumps[i] = jump
    if (jump > highestJump) highestJump = jump
  }
  if (highestJump === 0) return onsets
  return jumps.map((jump, i) => Math.max(onsets[i], (highestOnset * jump) / highestJump))
}

/** Notes that are an overtone of a note sounding below them. */
function dropOvertones(notes: HeardNote[]): HeardNote[] {
  return notes.filter(
    (note) =>
      !notes.some(
        (below) =>
          OVERTONES.has(note.pitch - below.pitch) &&
          below.start <= note.start + 0.05 &&
          below.end > note.start + 0.03 &&
          note.level < OVERTONE_LEVEL * below.level,
      ),
  )
}

export function extractNotes(activations: Activations, options: ExtractionOptions): HeardNote[] {
  const { frames } = activations
  const count = Math.floor(frames.length / KEYS)
  const onsets = withInferredOnsets(activations)
  const lowKey = Math.max(0, options.lowest - LOWEST_KEY)
  const highKey = Math.min(KEYS - 1, options.highest - LOWEST_KEY)
  // What no note has claimed yet: a note takes its frames, and its neighbour keys' too.
  const left = frames.slice()
  const notes: HeardNote[] = []
  // Backwards, so a note ends where the next one of its pitch starts.
  for (let frame = count - 2; frame >= 0; frame -= 1) {
    for (let key = highKey; key >= lowKey; key -= 1) {
      const at = frame * KEYS + key
      const isPeak =
        onsets[at] > options.onset &&
        (frame === 0 || onsets[at - KEYS] < onsets[at]) &&
        onsets[at + KEYS] < onsets[at]
      if (!isPeak) continue
      let end = frame + 1
      let quiet = 0
      while (end < count - 1 && quiet < DIP_FRAMES) {
        quiet = left[end * KEYS + key] < FRAME_THRESHOLD ? quiet + 1 : 0
        end += 1
      }
      end -= quiet
      if (end - frame <= SHORTEST_NOTE) continue
      let level = 0
      for (let i = frame; i < end; i += 1) {
        level += frames[i * KEYS + key]
        left[i * KEYS + key] = 0
        if (key > 0) left[i * KEYS + key - 1] = 0
        if (key < KEYS - 1) left[i * KEYS + key + 1] = 0
      }
      notes.push({
        start: frameTime(frame),
        end: frameTime(end),
        pitch: key + LOWEST_KEY,
        level: level / (end - frame),
      })
    }
  }
  return dropOvertones(notes).sort((a, b) => a.start - b.start || a.pitch - b.pitch)
}
