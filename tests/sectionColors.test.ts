import { describe, expect, it } from 'vitest'
import { sectionColor, sectionStyle } from '../src/services/arranger/sectionColors'

describe('section colours', () => {
  it('goes by the name, without its number', () => {
    expect(sectionColor('Verse 1')).toBe(sectionColor('verse 2'))
    expect(sectionColor('Chorus')).not.toBe(sectionColor('Verse'))
    expect(sectionColor('Something else')).toMatch(/^var\(--section-[1-8]\)$/)
    expect(sectionColor('')).toMatch(/^var\(--section-[1-8]\)$/)
  })

  it('keeps a colour someone chose, with readable text', () => {
    const style = (red: number, green: number, blue: number) => sectionStyle('Solo', { red, green, blue })
    expect(style(255, 0, 0)['--section']).toBe(sectionColor('Solo'))
    expect(style(250, 220, 40)).toEqual({
      '--section': 'rgb(250, 220, 40)',
      '--section-text': 'var(--gray-1000)',
    })
    expect(style(20, 30, 90)['--section-text']).toBe('var(--gray-0)')
  })
})
