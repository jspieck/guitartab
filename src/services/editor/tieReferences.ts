import { toRaw } from 'vue'
import Song, { type Note } from '../../stores/song'

/**
 * `note.tiedTo` names the note a tie continues by bar and beat number, so every edit that adds,
 * removes or moves beats (lengths, tuplets, inserted beats, pastes) can leave it on a wrong or
 * missing beat, also in the bars after the edited one. `recordBarEdit` calls this once after
 * every edit instead of each command shifting the numbers itself.
 */

interface Position {
  blockId: number
  beatId: number
}

/** The beat right before a beat in its voice, over bar lines. */
function beatBefore(trackId: number, voiceId: number, at: Position): Position | null {
  if (at.beatId > 0) return { blockId: at.blockId, beatId: at.beatId - 1 }
  const blockId = at.blockId - 1
  const beats = toRaw(Song.measures)[trackId]?.[blockId]?.[voiceId]
  return beats != null && beats.length > 0 ? { blockId, beatId: beats.length - 1 } : null
}

function noteAt(trackId: number, voiceId: number, at: Position, string: number): Note | null {
  return toRaw(Song.measures)[trackId]?.[at.blockId]?.[voiceId]?.[at.beatId]?.notes?.[string] ?? null
}

/** What is wrong with the tie at `at`: null = nothing, 'none' = it continues no note, else its origin. */
function tieProblem(
  trackId: number,
  voiceId: number,
  at: Position,
  string: number,
): Position | 'none' | null {
  const { tiedTo } = noteAt(trackId, voiceId, at, string)!
  const direct = beatBefore(trackId, voiceId, at)
  if (direct == null || noteAt(trackId, voiceId, direct, string) == null) return 'none'
  // pasted and split beats: the origin was not recorded, which is fine
  if (tiedTo == null || tiedTo.blockId < 0) return null
  for (let from: Position | null = direct; from != null; from = beatBefore(trackId, voiceId, from)) {
    const note = noteAt(trackId, voiceId, from, string)
    if (note == null) break
    if (from.blockId === tiedTo.blockId && from.beatId === tiedTo.beatId) return null
    if (!note.tied) break
  }
  return direct
}

/** Repairs one voice of one bar; `include` runs before the first change. True when the bar holds ties. */
function repairBar(trackId: number, blockId: number, voiceId: number, include: () => void): boolean {
  const beats = toRaw(Song.measures)[trackId]?.[blockId]?.[voiceId] ?? []
  let hasTies = false
  toRaw(beats).forEach((beat, beatId) => {
    toRaw(beat)?.notes?.forEach((rawNote, string) => {
      if (!rawNote?.tied) return
      hasTies = true
      const problem = tieProblem(trackId, voiceId, { blockId, beatId }, string)
      if (problem == null) return
      include()
      const note = Song.measures[trackId][blockId][voiceId][beatId].notes[string]!
      if (problem === 'none') {
        // As on import: a tie that continues nothing is a note of its own (it would be silent).
        note.tied = false
        note.tiedTo = { blockId: -1, beatId: -1 }
      } else {
        note.tiedTo = problem
      }
    })
  })
  return hasTies
}

/**
 * Points the ties in the edited bars, and in the bars after them that they reach into, at the
 * notes they continue. `include(blockId)` is called before a bar is changed (undo snapshots).
 */
export function repairTieOrigins(
  trackId: number,
  blockIds: readonly number[],
  include: (blockId: number) => void,
): void {
  const voices = Song.measures[trackId]?.[blockIds[0]]?.length ?? 0
  const edited = [...blockIds].sort((a, b) => a - b)
  for (let voiceId = 0; voiceId < voices; voiceId += 1) {
    const done = new Set<number>()
    for (const start of edited) {
      const barCount = Song.measures[trackId].length
      for (let blockId = start; blockId < barCount && !done.has(blockId); blockId += 1) {
        done.add(blockId)
        const hasTies = repairBar(trackId, blockId, voiceId, () => include(blockId))
        // A tie reaches a later bar only through every bar between.
        if (blockId > start && !hasTies) break
      }
    }
  }
}
