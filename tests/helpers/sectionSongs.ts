import { readFileSync } from 'node:fs'
import { toRaw } from 'vue'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { EXAMPLE_SONGS } from '../../src/data/exampleSongs'
import Song from '../../src/stores/song'
import { songState } from '../../src/stores/songState'
import { songInvariantProblems } from '../../src/utils/songInvariants'

/**
 * Moves, duplicates, resizes and deletes every section of every `parts`-th example song
 * (Big win 53): the song stays sound and undo/redo restore it exactly. Split over several
 * test files (`sectionSongs*.test.ts`), which Vitest runs side by side.
 */
export function testSectionsOfExampleSongs(part: number, parts: number): void {
  const snapshot = () => {
    const song = toRaw(songState)
    return JSON.stringify([song.measureMeta, song.measures, song.tracks, song.numMeasures])
  }
  const problems = () => songInvariantProblems(toRaw(songState) as never)

  describe(`every section of the example songs, part ${part + 1} of ${parts}`, () => {
    // the song is checked here once per edit, not twice more around each command
    beforeAll(async () =>
      (await import('../../src/services/editor/songInvariantCheck')).setInvariantChecks(false),
    )
    afterAll(async () =>
      (await import('../../src/services/editor/songInvariantCheck')).setInvariantChecks(true),
    )
    beforeEach(() => {
      vi.stubGlobal('fetch', async (url: string) => {
        return new Response(readFileSync(`public/examples/${url.split('/').pop()!}`))
      })
    })
    afterEach(() => vi.unstubAllGlobals())

    for (const example of EXAMPLE_SONGS.filter((_, index) => index % parts === part)) {
      it(`${example.id}: every edit keeps the song sound, undo is exact`, async () => {
        const { openExampleSong } = await import('../../src/services/exampleSongs')
        const { undoHistory } = await import('../../src/services/editor/editCommands')
        const sectionsOf = await import('../../src/services/arranger/sectionCommands')
        const { currentSections, duplicateSection, moveSection, resizeSection } = sectionsOf
        await openExampleSong(example.id)
        // the MIDI pieces have no markers: cut them into eight sections
        if (currentSections().length < 2) {
          const length = Math.max(4, Math.ceil(Song.numMeasures / 8))
          for (let bar = 0; bar < Song.numMeasures; bar += length)
            sectionsOf.renameSection(bar, `Part ${bar}`)
        }
        const start = snapshot()
        expect(problems()).toEqual([])
        const sections = currentSections()
        for (const [index, { startBlock, endBlock }] of sections.entries()) {
          const other = sections[(index + 2) % sections.length]
          const edits: [string, () => unknown][] = [
            ['duplicate', () => duplicateSection(startBlock)],
            ['to the start', () => moveSection(startBlock, 0)],
            ['to the end', () => moveSection(startBlock, Song.numMeasures)],
            ['between', () => moveSection(startBlock, other.startBlock)],
            ['longer', () => resizeSection(startBlock, endBlock - startBlock + 2)],
            ['shorter', () => resizeSection(startBlock, endBlock - startBlock - 1)],
            ['delete', () => sectionsOf.deleteSection(startBlock)],
          ]
          for (const [kind, [label, edit]] of edits.entries()) {
            const where = `${label} of section ${index} (bar ${startBlock})`
            if (!edit()) continue
            expect(problems(), where).toEqual([])
            // Serializing a long song takes most of the time: undo is compared after every edit
            // (and a redo between), the redone song for another kind of edit in each section.
            const compareRedo = kind === index % edits.length
            const after = compareRedo ? snapshot() : ''
            undoHistory.undo()
            undoHistory.redo()
            if (compareRedo) expect(snapshot() === after, `redo of ${where}`).toBe(true)
            undoHistory.undo()
            expect(snapshot() === start, `undo of ${where}`).toBe(true)
          }
        }
      }, 60_000)
    }
  })
}
