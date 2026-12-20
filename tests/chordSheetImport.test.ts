import { beforeEach, describe, expect, it, vi } from 'vitest'
import { toRaw } from 'vue'
import Song from '../src/stores/song'
import { songInvariantProblems } from '../src/utils/songInvariants'
import { importSongFile } from '../src/services/songImport'
import { ImportError } from '../src/services/importErrors'
import { currentSongSheet, decodeSheetText, diagramFor } from '../src/services/chordSheet/chordSheetCommands'
import { writeChordPro } from '../src/services/chordSheet/sheetModel'

vi.mock('../src/utils/frameTasks', () => ({
  default: { mutate: (fn: () => void) => fn(), measure: (fn: () => void) => fn() },
}))
vi.mock('../src/services/audio/audioGraph', () =>
  import('./helpers/legacyMocks').then((m) => m.audioGraphModule),
)
vi.mock('../src/services/playback', () => import('./helpers/legacyMocks').then((m) => m.playbackModule))
vi.mock('../src/services/midi/liveInput', () =>
  import('./helpers/legacyMocks').then((m) => m.liveInputModule),
)

const CHORDPRO = `{title: Morning Road}
{artist: The Testers}
{capo: 3}
{tempo: 100}

{start_of_verse: Verse 1}
[G]Walking down the [C]morning road
{c: softly}
The [D]sun is beau[Em]tiful
{end_of_verse}

{soc}
[C]Sing it [G]out
{eoc}
`

const invariants = () =>
  songInvariantProblems({
    measures: toRaw(Song.measures),
    measureMeta: toRaw(Song.measureMeta),
    tracks: toRaw(Song.tracks),
  })

describe('opening chord sheets', () => {
  beforeEach(() => {
    Song.initEmptySong()
  })

  it('opens a .cho file as a strummed song and reads it back as the same sheet', async () => {
    const warnings = await importSongFile('morning.cho', new TextEncoder().encode(CHORDPRO), { quiet: true })
    expect(warnings).toEqual([])
    expect(Song.songDescription.title).toBe('Morning Road')
    expect(Song.tracks).toHaveLength(1)
    expect(Song.tracks[0].capo).toBe(3)
    expect(Song.bpm).toBe(100)
    expect(Song.measureMeta[0].marker?.text).toBe('Verse 1')
    expect(invariants()).toEqual([])
    const { sheet, diagrams } = currentSongSheet()
    // Written back in the long forms; the comment stays on the line it came before.
    expect(writeChordPro({ ...sheet, time: '' })).toBe(
      CHORDPRO.replace('{c: softly}', '{comment: softly}')
        .replace('{soc}', '{start_of_chorus: Chorus}')
        .replace('{eoc}', '{end_of_chorus}'),
    )
    // The song's own diagrams, lowest string first.
    expect(diagramFor('G', diagrams).frets).toEqual([3, 2, 0, 0, 0, 3])
  })

  it('opens plain text, also in Windows-1252, and reports skipped parts', async () => {
    const latin = Uint8Array.from([...'Grüße\n\nG      C\nSchön ist es\n'].map((char) => char.charCodeAt(0)))
    expect(decodeSheetText(latin)).toContain('Schön')
    await importSongFile('song.txt', latin, { quiet: true })
    expect(Song.songDescription.title).toBe('Grüße')
    const lyrics = Song.measures[0].flatMap((bar) => bar[0].map((beat) => beat.lyrics?.[0]).filter(Boolean))
    expect(lyrics).toEqual(['Schön', 'ist', 'es'])

    const warnings = await importSongFile(
      'tab.chopro',
      new TextEncoder().encode('{sot}\ne|--|\n{eot}\n{x_odd: 1}\n[Am]la'),
      { quiet: true },
    )
    expect(warnings).toEqual(['2 parts of the chord sheet (tab blocks or unknown directives)'])
  })

  it('keeps the open song when the text has no chords or lyrics', async () => {
    await importSongFile('morning.cho', new TextEncoder().encode(CHORDPRO), { quiet: true })
    await expect(
      importSongFile('empty.cho', new TextEncoder().encode('{title: Nothing}')),
    ).rejects.toBeInstanceOf(ImportError)
    expect(Song.songDescription.title).toBe('Morning Road')
  })
})
