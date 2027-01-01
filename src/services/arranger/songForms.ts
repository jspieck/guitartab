/** Song forms to start from (Big win 53): the sections of a new song, empty. Pure data. */
export interface FormSection {
  name: string
  bars: number
  /** numerals per bar, for forms that are a chord progression (the blues) */
  degrees?: readonly string[]
}

export interface SongForm {
  id: string
  name: string
  sections: readonly FormSection[]
}

const BLUES = ['I7', 'IV7', 'I7', 'I7', 'IV7', 'IV7', 'I7', 'I7', 'V7', 'IV7', 'I7', 'V7'] as const

export const SONG_FORMS: readonly SongForm[] = [
  {
    id: 'verse-chorus',
    name: 'Verse – chorus',
    sections: [
      { name: 'Verse', bars: 8 },
      { name: 'Chorus', bars: 8 },
      { name: 'Verse', bars: 8 },
      { name: 'Chorus', bars: 8 },
    ],
  },
  {
    id: 'aaba',
    name: 'AABA',
    sections: [
      { name: 'A', bars: 8 },
      { name: 'A', bars: 8 },
      { name: 'B', bars: 8 },
      { name: 'A', bars: 8 },
    ],
  },
  { id: 'blues', name: '12-bar blues', sections: [{ name: 'Blues', bars: 12, degrees: BLUES }] },
  {
    id: 'riff-song',
    name: 'Intro – riff – verse – chorus – bridge',
    sections: [
      { name: 'Intro', bars: 4 },
      { name: 'Riff', bars: 4 },
      { name: 'Verse', bars: 8 },
      { name: 'Chorus', bars: 8 },
      { name: 'Riff', bars: 4 },
      { name: 'Verse', bars: 8 },
      { name: 'Chorus', bars: 8 },
      { name: 'Bridge', bars: 8 },
      { name: 'Chorus', bars: 8 },
    ],
  },
]
