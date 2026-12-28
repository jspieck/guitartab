import { describe, expect, it } from 'vitest'
import Duration from '../src/utils/duration'
import { songInvariantProblems } from '../src/utils/songInvariants'
import { drumLine } from '../src/utils/drumLines'
import Song from '../src/stores/song'
import {
  formatProgression,
  keyOfChord,
  parseChordName,
  parseProgression,
  progressionFromChordNames,
  twelveBarBlues,
} from '../src/services/jam/chordProgression'
import {
  generateJam,
  jamProblems,
  placeOnBass,
  splitTicks,
  type JamOptions,
} from '../src/services/jam/jamGenerator'
import { JAM_STYLES, METERS, steps, styleMeters, type Meter } from '../src/services/jam/jamStyles'
import { builtInVoicing, GUITAR_TUNING, libraryVoicing } from '../src/services/jam/voicings'

const ALL_PARTS = { guitar: true, keys: true, bass: true, drums: true }
const names = (text: string, barsPerChord = 1) =>
  parseProgression(text, barsPerChord).bars.map((bar) => bar.map((chord) => chord.name).join(' '))

describe('chord names', () => {
  it('reads root, quality and slash bass', () => {
    expect(parseChordName('Am')).toMatchObject({ root: 9, quality: 'minor', bass: 9, intervals: [0, 3, 7] })
    expect(parseChordName('F#m7b5')).toMatchObject({ root: 6, quality: 'halfDiminished' })
    expect(parseChordName('Bb')).toMatchObject({ root: 10, quality: 'major' })
    expect(parseChordName('Ebmaj7')).toMatchObject({ root: 3, quality: 'major7' })
    expect(parseChordName('C/E')).toMatchObject({ root: 0, bass: 4, name: 'C/E' })
    expect(parseChordName('D7/F#')).toMatchObject({ root: 2, bass: 6, quality: 'dominant7' })
    expect(parseChordName('E5')).toMatchObject({ quality: 'power', intervals: [0, 7] })
    expect(parseChordName('Asus2')).toMatchObject({ quality: 'sus2' })
    expect(parseChordName('G7sus4')).toMatchObject({ quality: 'sus4', intervals: [0, 5, 7, 10] })
    expect(parseChordName('am')?.name).toBe('Am')
  })

  it('refuses what is not a chord', () => {
    for (const text of ['H', 'Cx', 'C/H', 'C/E/G', '', 'Amajj7', '7']) expect(parseChordName(text)).toBeNull()
  })

  it('finds the key of a tonic chord', () => {
    expect(keyOfChord(parseChordName('C')!)).toEqual({ fifths: 0, minor: false })
    expect(keyOfChord(parseChordName('Am')!)).toEqual({ fifths: 0, minor: true })
    expect(keyOfChord(parseChordName('Bb')!)).toEqual({ fifths: -2, minor: false })
    expect(keyOfChord(parseChordName('F#m')!)).toEqual({ fifths: 3, minor: true })
    expect(keyOfChord(parseChordName('E7')!)).toEqual({ fifths: 4, minor: false })
  })
})

describe('chord progressions', () => {
  it('gives each chord its bars', () => {
    expect(names('Am F C G')).toEqual(['Am', 'F', 'C', 'G'])
    expect(names('Am F', 2)).toEqual(['Am', 'Am', 'F', 'F'])
    expect(names('Am, F – C')).toEqual(['Am', 'F', 'C'])
  })

  it('reads bar lines, shared bars and % repeats', () => {
    expect(names('| Am | F | C G |')).toEqual(['Am', 'F', 'C G'])
    expect(names('| Am | % | F G |', 4)).toEqual(['Am', 'Am', 'F G'])
    expect(names('||: Am | F :||')).toEqual(['Am', 'F'])
  })

  it('repeats groups, bars and chords with xN', () => {
    expect(names('(Am F) x2 C')).toEqual(['Am', 'F', 'Am', 'F', 'C'])
    expect(names('[ | Am | F | ] x2')).toEqual(['Am', 'F', 'Am', 'F'])
    expect(names('Am x3 G')).toEqual(['Am', 'Am', 'Am', 'G'])
    expect(names('| C | G | x2')).toEqual(['C', 'G', 'G'])
  })

  it('reports problems with their place', () => {
    const parsed = parseProgression('Am Hm F')
    expect(names('Am Hm F')).toEqual(['Am', 'F'])
    expect(parsed.errors).toEqual([{ message: '"Hm" isn\'t a chord name I know', at: 3 }])
    expect(parseProgression('x2 Am').errors[0].message).toMatch(/nothing before it/)
    expect(parseProgression('(Am F').errors[0].message).toMatch(/not closed/)
    expect(parseProgression('Am )').errors[0].message).toMatch(/wasn't opened/)
    expect(parseProgression('| C D E F G |').errors[0].message).toMatch(/At most 4/)
    expect(parseProgression('').errors).toEqual([])
    expect(parseProgression('Am x200').errors[0].message).toMatch(/x1 to x64/)
  })

  it('formats bars back and writes the 12-bar blues', () => {
    expect(formatProgression(parseProgression('Am F C G').bars)).toBe('| Am | F | C | G |')
    expect(twelveBarBlues(9)).toBe('| A7 | A7 | A7 | A7 | D7 | D7 | A7 | A7 | E7 | D7 | A7 | E7 |')
    expect(twelveBarBlues(10)).toBe('| Bb7 | Bb7 | Bb7 | Bb7 | Eb7 | Eb7 | Bb7 | Bb7 | F7 | Eb7 | Bb7 | F7 |')
  })

  it('checks that chords split the bar on beats', () => {
    const bars = parseProgression('| C G Am |').bars
    expect(jamProblems(bars, '4/4')).toEqual(['Bar 1 has 3 chords; a 4/4 bar splits into 1, 2, 4.'])
    expect(jamProblems(bars, '3/4')).toEqual([])
    expect(jamProblems(parseProgression('| C G |').bars, '3/4')).toHaveLength(1)
  })
})

describe('voicings', () => {
  const pitchClasses = (voicing: number[]) =>
    new Set(voicing.flatMap((fret, string) => (fret < 0 ? [] : [(GUITAR_TUNING[string] + fret) % 12])))

  it('plays the notes of the chord, the root lowest', () => {
    for (const root of ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B']) {
      for (const suffix of ['', 'm', '7', 'maj7', 'm7', 'sus4', 'sus2', 'dim', 'm7b5', 'aug', '5', 'dim7']) {
        const chord = parseChordName(root + suffix)!
        const voicing = builtInVoicing(chord)
        const expected = new Set(chord.intervals.map((interval) => (chord.root + interval) % 12))
        const played = pitchClasses(voicing)
        expect(
          [...played].every((pc) => expected.has(pc)),
          `${chord.name}: ${voicing}`,
        ).toBe(true)
        const lowest = voicing.findIndex((fret) => fret >= 0)
        expect((GUITAR_TUNING[lowest] + voicing[lowest]) % 12, `${chord.name} root`).toBe(chord.root)
        expect(Math.max(...voicing), chord.name).toBeLessThanOrEqual(15)
      }
    }
  })

  it('prefers open chords and makes power chords on request', () => {
    expect(builtInVoicing(parseChordName('C')!)).toEqual([-1, 3, 2, 0, 1, 0])
    expect(builtInVoicing(parseChordName('F')!)).toEqual([1, 3, 3, 2, 1, 1])
    expect(builtInVoicing(parseChordName('A')!, { power: true })).toEqual([5, 7, 7, -1, -1, -1])
    expect(builtInVoicing(parseChordName('C')!, { power: true })).toEqual([-1, 3, 5, 5, -1, -1])
  })

  it('takes a shape from the chord library', () => {
    const library = new Map([['G', { ...Song.defaultChord(), name: 'G', frets: [3, 3, 0, 0, 2, 3] }]])
    expect(libraryVoicing(library, 'G')).toEqual([3, 2, 0, 0, 3, 3])
    expect(libraryVoicing(library, 'Am')).toBeNull()
  })
})

describe('jam generator', () => {
  it('splits lengths into note values', () => {
    expect(splitTicks(64)).toEqual([{ code: 'w', dotted: false }])
    expect(splitTicks(20)).toEqual([
      { code: 'q', dotted: false },
      { code: 's', dotted: false },
    ])
    expect(splitTicks(96)).toEqual([{ code: 'w', dotted: true }])
  })

  it('places bass notes near the hand', () => {
    expect(placeOnBass(28, 0)).toEqual([0, 0])
    expect(placeOnBass(33, 0)).toEqual([1, 0])
    expect(placeOnBass(40, 5)).toEqual([1, 7])
  })

  it('has patterns of a whole bar for every style and time signature', () => {
    for (const style of JAM_STYLES) {
      for (const meter of styleMeters(style)) {
        const patterns = style.patterns[meter]!
        const length = METERS[meter].steps
        const all = [
          ...Object.values({ ...patterns.drums }),
          ...Object.values({ ...patterns.drumsTurn }),
          ...patterns.bass,
          ...patterns.guitar,
          ...patterns.keys,
        ]
        for (const pattern of all)
          expect(steps(pattern), `${style.id} ${meter} ${pattern}`).toHaveLength(length)
      }
    }
    const meters = new Set(JAM_STYLES.flatMap(styleMeters))
    expect([...meters].sort()).toEqual(['12/8', '3/4', '4/4', '6/8'])
  })

  const progression = '| Am | F | C | G | Am | F | C | G/B |'
  const cases = JAM_STYLES.flatMap((style) => styleMeters(style).map((meter) => [style, meter] as const))

  it.each(cases.map(([style, meter]) => [style.id, meter]))('%s in %s makes a valid song', (id, meter) => {
    const style = JAM_STYLES.find((candidate) => candidate.id === id)!
    const text = style.twelveBar ? twelveBarBlues(9) : progression
    const { bars } = parseProgression(text)
    const options: JamOptions = {
      bars,
      meter: meter as Meter,
      tempo: style.tempo,
      style: style.id,
      parts: ALL_PARTS,
    }
    const { song, progressionBars } = generateJam(options)

    // Bars: the progression plus the ending; every track, both voices, exactly full.
    expect(progressionBars).toBe(bars.length)
    expect(song.measureMeta).toHaveLength(bars.length + 1)
    expect(song.tracks.map((track) => track.name)).toEqual([
      style.guitar.name,
      style.keys.name,
      'Bass',
      'Drums',
    ])
    const barTicks = Duration.getDurationOfBar(song.measureMeta[0])
    for (const [t, trackBars] of song.measures.entries()) {
      expect(trackBars).toHaveLength(bars.length + 1)
      for (const [b, voices] of trackBars.entries()) {
        for (const voice of voices) {
          const ticks = voice.reduce((sum, beat) => sum + Duration.getDurationOfNote(beat, false), 0)
          expect(ticks, `${song.tracks[t].name} bar ${b + 1}`).toBeCloseTo(barTicks)
        }
      }
    }
    expect(songInvariantProblems(song)).toEqual([])
    expect(song.measureMeta[0]).toMatchObject({ bpm: style.tempo, timeMeterPresent: true })

    // Drum notes on their own lines, General MIDI drum notes as frets.
    const drums = song.measures[3]
    expect(song.tracks[3].channel.index).toBe(9)
    for (const beat of drums.flatMap((voices) => voices[0])) {
      beat.notes.forEach((note, line) => {
        if (note != null) expect(drumLine(note.fret), `drum ${note.fret}`).toBe(line)
      })
    }
    // A crash on bar 1.
    expect(drums[0][0][0].notes.some((note) => note?.fret === 49)).toBe(true)

    // The bass starts every chord on its bass note.
    const bass = song.measures[2]
    const tuning = song.tracks[2].strings
    bars.forEach((chords, b) => {
      const firstNote = bass[b][0].find((beat) => beat.notes.some((note) => note != null))!
      const note = firstNote.notes.find((one) => one != null)!
      expect((tuning[note.string] + note.fret) % 12, `bar ${b + 1}`).toBe(chords[0].bass)
    })

    // The guitar names the chords where they change.
    const named = song.measures[0].flatMap((voices) => voices[0]).filter((beat) => beat.chord)
    expect(named[0].chord?.name).toBe(bars[0][0].name)
    expect(song.chords[0].size).toBeGreaterThan(1)
  })

  it('splits bars between chords and fills phrases', () => {
    const { bars } = parseProgression('| C G | Am | F | C | Dm | G | C | G |')
    const { song } = generateJam({ bars, meter: '4/4', tempo: 100, style: 'rock', parts: ALL_PARTS })
    const guitarBar = song.measures[0][0][0]
    expect(guitarBar.filter((beat) => beat.chord).map((beat) => beat.chord?.name)).toEqual(['C', 'G'])
    // The G starts on beat 3 (32 ticks in).
    let ticks = 0
    for (const beat of guitarBar) {
      if (beat.chord?.name === 'G') break
      ticks += Duration.getDurationOfNote(beat, false)
    }
    expect(ticks).toBe(32)
    const toms = (bar: number) =>
      song.measures[3][bar][0].some((beat) =>
        beat.notes.some((note) => note != null && [45, 47, 48].includes(note.fret)),
      )
    expect([0, 1, 2, 3, 4, 5, 6, 7].map(toms)).toEqual([false, false, false, true, false, false, false, true])
  })

  it('repeats the progression to a length and leaves the ending out on request', () => {
    const { bars } = parseProgression('Am G')
    const { song, progressionBars } = generateJam({
      bars,
      meter: '4/4',
      tempo: 90,
      style: 'funk',
      parts: { guitar: false, keys: false, bass: true, drums: false },
      minBars: 5,
      ending: false,
      channels: { bass: 4 },
    })
    expect(progressionBars).toBe(5)
    expect(song.measureMeta).toHaveLength(5)
    expect(song.tracks.map((track) => [track.name, track.channel.index])).toEqual([['Bass', 4]])
    expect(songInvariantProblems(song)).toEqual([])
  })

  it('refuses what it cannot play', () => {
    const { bars } = parseProgression('Am F')
    const base = { bars, meter: '4/4' as Meter, tempo: 100, style: 'rock' as const, parts: ALL_PARTS }
    expect(() => generateJam({ ...base, bars: [] })).toThrow(/no chords/)
    expect(() => generateJam({ ...base, meter: '12/8' })).toThrow(/no 12\/8/)
    expect(() =>
      generateJam({ ...base, parts: { guitar: false, keys: false, bass: false, drums: false } }),
    ).toThrow(/at least one/)
    expect(() => generateJam({ ...base, bars: parseProgression('| C G Am |').bars })).toThrow(/3 chords/)
  })
})

describe('chords from a song', () => {
  it('lines the progression up with the bars', () => {
    expect(progressionFromChordNames([[], ['Am'], [], ['F', 'G'], []])).toBe('| Am | Am | Am | F G | G |')
    expect(progressionFromChordNames([[], []])).toBe('')
  })
})
