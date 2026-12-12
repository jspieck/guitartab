import { toRaw } from 'vue'
import { songState } from '../../stores/songState'
import { songInvariantProblems, type SongData } from '../../utils/songInvariants'

/**
 * Runs the song invariants (`utils/songInvariants.ts`) around every command, undo and redo in
 * dev builds, unit tests and e2e (`import.meta.env.DEV`; the production build drops it).
 *
 * Only problems an edit *adds* are reported: imported files can be inconsistent already
 * (overfull bars, broken tuplets saved by other programs), and that is not the edit's fault.
 * A report is a console error with the command's name, kept in `songInvariantFailures`;
 * e2e tests fail on it (`e2e/test.ts`), unit tests too (`tests/setup.ts`).
 */
export const songInvariantFailures: string[] = []
// Also on globalThis, so tests/setup.ts can read it without importing (and so loading) the stores.
if (import.meta.env.DEV)
  (globalThis as { __songInvariantFailures?: string[] }).__songInvariantFailures = songInvariantFailures

function currentProblems(): string[] {
  const song = toRaw(songState) as unknown as SongData
  // Song mocks and half-built songs in unit tests: nothing to check yet.
  if (!Array.isArray(song?.measures) || !Array.isArray(song.measureMeta) || !Array.isArray(song.tracks))
    return []
  try {
    return songInvariantProblems(song)
  } catch (error) {
    return [`invariant check crashed: ${String(error)}`]
  }
}

/** Runs `change` and reports invariant problems it introduced. */
export function withInvariantCheck(label: string, change: () => void): void {
  if (!import.meta.env.DEV || !checksEnabled) {
    change()
    return
  }
  const before = new Set(currentProblems())
  change()
  const added = currentProblems().filter((problem) => !before.has(problem))
  if (added.length === 0) return
  const report = `[song invariants] "${label}" broke the song data:\n  ${added.join('\n  ')}`
  songInvariantFailures.push(report)
  console.error(report)
  if (typeof document !== 'undefined')
    document.documentElement.dataset.songInvariantFailures = String(songInvariantFailures.length)
}

let checksEnabled = true

/** For benchmarks: the check walks the whole song twice per command. */
export function setInvariantChecks(enabled: boolean): void {
  checksEnabled = enabled
}

/** Tests: start the next test with an empty list. */
export function takeSongInvariantFailures(): string[] {
  return songInvariantFailures.splice(0)
}
