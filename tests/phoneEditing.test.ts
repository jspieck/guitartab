import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { EDGE_PX, edgeScrollStep } from '../src/services/phoneEditing/edgeScroll'

describe('scrolling while a finger drags', () => {
  it('stands still in the middle and gets faster towards the edges', () => {
    expect(edgeScrollStep(300, 48, 500)).toBe(0)
    expect(edgeScrollStep(48 + EDGE_PX, 48, 500)).toBeCloseTo(0)
    expect(edgeScrollStep(48 + EDGE_PX / 2, 48, 500)).toBeCloseTo(-6)
    expect(edgeScrollStep(500 - EDGE_PX / 2, 48, 500)).toBeCloseTo(6)
  })

  it('has a top speed, also with the finger outside the tab', () => {
    expect(edgeScrollStep(0, 48, 500)).toBe(-12)
    expect(edgeScrollStep(800, 48, 500)).toBe(12)
  })
})

describe('the note pad', () => {
  it('takes the pages from the toolbar table, so a new tool shows up on the phone', () => {
    const pad = readFileSync('src/components/compact/TouchNotePad.vue', 'utf8')
    for (const source of [
      "groupsOfTab('effects')",
      "actionsInGroup('dynamics')",
      "actionsInGroup('bar')",
      "actionsInGroup('text')",
      "actionsInGroup('length')",
    ])
      expect(pad).toContain(source)
  })
})
